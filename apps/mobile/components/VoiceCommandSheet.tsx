import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { theme } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { Btn, Card, Feedback, Muted, StatusPill } from '@/components/ui';
import { VoiceWaveform } from '@/components/VoiceWaveform';
import type { VoiceCommandResult, VoiceHistoryItem, VoiceRole, VoiceSuggestion } from '@/lib/voiceApi';
import { voiceDeepLink } from '@/lib/voiceApi';

export function VoiceCommandSheet({
  visible,
  role,
  listening,
  transcript,
  liveIntent,
  preview,
  result,
  error,
  busy,
  suggestions,
  history,
  speakEnabled,
  onClose,
  onToggleListen,
  onChangeTranscript,
  onPreview,
  onRun,
  onConfirm,
  onCancelConfirm,
  onPickSuggestion,
  onReplayHistory,
  onToggleSpeak,
}: {
  visible: boolean;
  role: VoiceRole;
  listening: boolean;
  transcript: string;
  liveIntent: string;
  preview: VoiceCommandResult | null;
  result: VoiceCommandResult | null;
  error: string;
  busy: boolean;
  suggestions: VoiceSuggestion[];
  history: VoiceHistoryItem[];
  speakEnabled: boolean;
  onClose: () => void;
  onToggleListen: () => void;
  onChangeTranscript: (text: string) => void;
  onPreview: () => void;
  onRun: () => void;
  onConfirm: () => void;
  onCancelConfirm: () => void;
  onPickSuggestion: (prompt: string) => void;
  onReplayHistory: (item: VoiceHistoryItem) => void;
  onToggleSpeak: (value: boolean) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const needsConfirm = !!preview?.requiresConfirmation && !result?.createdId;
  const openRoute = result?.deepLink || preview?.deepLink;

  useEffect(() => {
    if (!visible) setEditing(false);
  }, [visible]);

  const planSteps = useMemo(() => preview?.plan?.steps || result?.plan?.steps || [], [preview, result]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Voice Command</Text>
              <Muted>Speak what you want created. Edit the transcript, then run it.</Muted>
            </View>
            <StatusPill label={role === 'admin' ? 'Admin' : 'Client'} tone={role === 'admin' ? 'purple' : 'cyan'} />
            <Pressable onPress={onClose} style={styles.close} accessibilityLabel="Close voice commands">
              <Ionicons name="close" size={22} color={theme.text} />
            </Pressable>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Card accent="cyan" style={styles.listenCard}>
              <VoiceWaveform active={listening} />
              <Pressable
                onPress={() => {
                  haptic(listening ? 'warning' : 'medium');
                  onToggleListen();
                }}
                style={[styles.micBtn, listening && styles.micBtnLive]}
                accessibilityLabel={listening ? 'Stop listening' : 'Start listening'}
              >
                <Ionicons name={listening ? 'stop' : 'mic'} size={28} color={theme.bg} />
              </Pressable>
              <Text style={styles.listenLabel}>{listening ? 'Listening… tap to stop' : 'Tap the mic and speak'}</Text>
            </Card>

            <Text style={styles.label}>Live transcript</Text>
            <TextInput
              style={styles.transcript}
              value={transcript}
              onChangeText={(text) => {
                setEditing(true);
                onChangeTranscript(text);
              }}
              placeholder="Your words appear here. You can edit them before running."
              placeholderTextColor={theme.muted}
              multiline
            />
            {liveIntent ? <Text style={styles.intent}>Interpreted: {liveIntent}</Text> : null}

            <View style={styles.rowBtns}>
              <Btn title={busy ? 'Working…' : 'Preview plan'} onPress={onPreview} variant="ghost" disabled={busy || !transcript.trim()} style={{ flex: 1 }} />
              <Btn title={busy ? 'Working…' : 'Run command'} onPress={onRun} disabled={busy || !transcript.trim()} style={{ flex: 1 }} />
            </View>
            {editing && !result?.createdId ? <Muted>Transcript edited — preview or run again.</Muted> : null}

            {error ? <Feedback message={error} tone="danger" /> : null}

            {planSteps.length ? (
              <Card style={{ marginTop: 12 }}>
                <Text style={styles.cardTitle}>{preview?.plan?.title || 'Plan'}</Text>
                {planSteps.map((step) => (
                  <Text key={step} style={styles.step}>• {step}</Text>
                ))}
              </Card>
            ) : null}

            {needsConfirm ? (
              <Card accent="purple" style={{ marginTop: 12 }}>
                <Text style={styles.cardTitle}>Confirm before running</Text>
                <Muted>{preview?.summary || preview?.intent?.summary || 'This action creates or launches workspace items.'}</Muted>
                <View style={styles.rowBtns}>
                  <Btn title="Cancel" onPress={onCancelConfirm} variant="ghost" style={{ flex: 1 }} />
                  <Btn title="Confirm & create" onPress={onConfirm} variant="purple" style={{ flex: 1 }} />
                </View>
              </Card>
            ) : null}

            {result?.summary ? (
              <Card accent="cyan" style={{ marginTop: 12 }}>
                <Text style={styles.cardTitle}>Done</Text>
                <Text style={styles.summary}>{result.summary}</Text>
                {result.createdId ? <Muted>Created ID: {result.createdId}</Muted> : null}
                {openRoute ? (
                  <Btn
                    title="Open Created Item"
                    onPress={() => {
                      onClose();
                      router.push(voiceDeepLink(openRoute) as never);
                    }}
                    style={{ marginTop: 10 }}
                  />
                ) : null}
              </Card>
            ) : null}

            <View style={styles.speakRow}>
              <Text style={styles.label}>Spoken confirmation</Text>
              <Switch
                value={speakEnabled}
                onValueChange={onToggleSpeak}
                trackColor={{ false: theme.panelSoft, true: theme.accent }}
              />
            </View>

            <Text style={styles.label}>Try an example</Text>
            <View style={styles.chips}>
              {suggestions.map((item) => (
                <Pressable key={item.id} onPress={() => onPickSuggestion(item.prompt)} style={styles.chip}>
                  <Text style={styles.chipText}>{item.prompt}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Recent commands</Text>
            {history.length === 0 ? (
              <Muted>No voice commands yet.</Muted>
            ) : (
              history.map((item) => (
                <Pressable key={item.id} onPress={() => onReplayHistory(item)}>
                  <Card style={{ marginBottom: 8 }}>
                    <Text style={styles.historyTitle}>{item.transcript}</Text>
                    <Muted>{item.summary}</Muted>
                  </Card>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2,4,8,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '92%',
    backgroundColor: theme.bgElevated,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    padding: 16,
    paddingBottom: 48,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 12,
  },
  title: {
    color: theme.text,
    fontSize: 22,
    fontWeight: '800',
  },
  close: {
    padding: 6,
  },
  listenCard: {
    alignItems: 'center',
    marginBottom: 12,
  },
  micBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  micBtnLive: {
    backgroundColor: theme.danger,
  },
  listenLabel: {
    color: theme.textSoft,
    marginTop: 8,
    fontWeight: '700',
  },
  label: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 12,
    marginBottom: 6,
  },
  transcript: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: theme.panelBorder,
    borderRadius: 14,
    padding: 12,
    color: theme.text,
    backgroundColor: theme.panel,
    textAlignVertical: 'top',
  },
  intent: {
    color: theme.accent,
    marginTop: 8,
    fontWeight: '700',
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  cardTitle: {
    color: theme.text,
    fontWeight: '800',
    marginBottom: 6,
  },
  step: {
    color: theme.textSoft,
    marginBottom: 4,
  },
  summary: {
    color: theme.text,
    marginBottom: 6,
  },
  speakRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chips: {
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: theme.panelBorder,
    backgroundColor: theme.panel,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  chipText: {
    color: theme.textSoft,
    fontWeight: '600',
  },
  historyTitle: {
    color: theme.text,
    fontWeight: '700',
    marginBottom: 4,
  },
});
