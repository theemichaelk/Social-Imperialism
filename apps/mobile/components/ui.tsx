import { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
  TextStyle,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { theme } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { ListSkeleton } from '@/components/Skeleton';

export function Screen({
  children,
  title,
  subtitle,
  refreshing,
  onRefresh,
  right,
  noPad,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  refreshing?: boolean;
  onRefresh?: () => void;
  right?: ReactNode;
  noPad?: boolean;
}) {
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        noPad && { paddingHorizontal: 0 },
        tablet && styles.contentTablet,
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh
          ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
          : undefined
      }
    >
      <View style={tablet ? styles.tabletInner : undefined}>
        {(title || right) ? (
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              {title ? <Text style={styles.title}>{title}</Text> : null}
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            {right}
          </View>
        ) : null}
        {children}
      </View>
    </ScrollView>
  );
}

export function Card({
  children,
  style,
  accent,
}: {
  children: ReactNode;
  style?: ViewStyle;
  accent?: 'cyan' | 'purple' | 'none';
}) {
  const borderColor =
    accent === 'purple'
      ? theme.panelBorderStrong
      : accent === 'none'
        ? 'transparent'
        : theme.panelBorder;
  return (
    <View style={[styles.card, { borderColor }, style]}>
      {children}
    </View>
  );
}

export function Btn({
  title,
  onPress,
  disabled,
  variant = 'primary',
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'ghost' | 'purple' | 'danger';
  style?: ViewStyle;
}) {
  const bg =
    variant === 'ghost'
      ? 'transparent'
      : variant === 'purple'
        ? theme.accent2
        : variant === 'danger'
          ? theme.danger
          : theme.accent;
  const color = variant === 'ghost' ? theme.accent : theme.bg;
  return (
    <Pressable
      style={[
        styles.btn,
        { backgroundColor: bg, borderColor: variant === 'ghost' ? theme.panelBorder : 'transparent' },
        disabled && styles.btnDisabled,
        style,
      ]}
      onPress={() => {
        haptic(variant === 'danger' ? 'warning' : 'medium');
        onPress();
      }}
      disabled={disabled}
    >
      <Text style={[styles.btnText, { color }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({
  value,
  onChangeText,
  placeholder,
  secure,
  multiline,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  secure?: boolean;
  multiline?: boolean;
}) {
  return (
    <TextInput
      style={[styles.input, multiline && { minHeight: 110, textAlignVertical: 'top' }]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={theme.muted}
      secureTextEntry={secure}
      autoCapitalize="none"
      autoCorrect={false}
      multiline={multiline}
    />
  );
}

export function Loader({ label }: { label?: string }) {
  return (
    <View style={styles.loader}>
      <ListSkeleton rows={3} />
      {label ? <Text style={styles.loaderLabel}>{label}</Text> : null}
    </View>
  );
}

export function StatusPill({
  label,
  tone = 'cyan',
}: {
  label: string;
  tone?: 'cyan' | 'green' | 'warn' | 'purple' | 'danger';
}) {
  const color =
    tone === 'green' ? theme.success
      : tone === 'warn' ? theme.warn
        : tone === 'purple' ? theme.accent2
          : tone === 'danger' ? theme.danger
            : theme.accent;
  return (
    <View style={[styles.pill, { borderColor: color, backgroundColor: `${color}22` }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

export function Feedback({
  message,
  tone = 'cyan',
}: {
  message: string;
  tone?: 'cyan' | 'green' | 'warn' | 'danger';
}) {
  if (!message) return null;
  const color =
    tone === 'green' ? theme.success
      : tone === 'warn' ? theme.warn
        : tone === 'danger' ? theme.danger
          : theme.accent;
  return (
    <View style={[styles.feedback, { borderColor: `${color}66`, backgroundColor: `${color}18` }]}>
      <Text style={[styles.feedbackText, { color }]}>{message}</Text>
    </View>
  );
}

export function Muted({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionLabel}>{children}</Text>
      {right}
    </View>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  if (!message) return null;
  return (
    <View style={styles.errorBanner}>
      <Text style={styles.errorTitle}>Something went wrong</Text>
      <Text style={styles.errorBody}>{message}</Text>
      {onRetry ? <Btn title="Retry" onPress={onRetry} variant="ghost" style={{ marginTop: 8 }} /> : null}
    </View>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  content: { padding: 16, paddingBottom: 48 },
  contentTablet: { paddingHorizontal: 28, paddingTop: 20 },
  tabletInner: { width: '100%', maxWidth: 920, alignSelf: 'center' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
    gap: 10,
  },
  title: { color: theme.text, fontSize: theme.type.title, fontWeight: '800', letterSpacing: 0.2 },
  subtitle: { color: theme.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  card: {
    backgroundColor: theme.panel,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#00d4ff',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  btn: {
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    borderWidth: 1,
  },
  btnDisabled: { opacity: 0.45 },
  btnText: { fontWeight: '800', fontSize: 14 },
  input: {
    backgroundColor: theme.panelSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    color: theme.text,
    padding: 14,
    marginBottom: 12,
    fontSize: 15,
  },
  loader: { paddingVertical: 8 },
  loaderLabel: { color: theme.muted, marginTop: 8, fontSize: 13, textAlign: 'center' },
  pill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  feedback: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
    marginBottom: 8,
  },
  feedbackText: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  muted: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginTop: 6,
  },
  sectionLabel: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  errorBanner: {
    backgroundColor: 'rgba(255, 92, 122, 0.1)',
    borderColor: 'rgba(255, 92, 122, 0.35)',
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 14,
    marginBottom: 12,
  },
  errorTitle: { color: theme.danger, fontWeight: '800', marginBottom: 4 },
  errorBody: { color: theme.textSoft, fontSize: 13, lineHeight: 18 },
  empty: {
    padding: 24,
    alignItems: 'center',
  },
  emptyTitle: { color: theme.text, fontWeight: '700', fontSize: 16 },
  emptyBody: { color: theme.muted, textAlign: 'center', marginTop: 6, fontSize: 13, lineHeight: 18 },
});
