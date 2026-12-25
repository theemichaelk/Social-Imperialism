import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { theme } from '@/lib/theme';
import { haptic } from '@/lib/haptics';
import { VoiceCommandSheet } from '@/components/VoiceCommandSheet';
import {
  fetchVoiceSuggestions,
  runVoiceCommand,
  transcribeVoiceClip,
  type VoiceCommandResult,
  type VoiceHistoryItem,
  type VoiceRole,
  type VoiceSuggestion,
} from '@/lib/voiceApi';
import { historyId, loadVoiceHistory, pushVoiceHistory } from '@/lib/voiceHistory';
import {
  requestMicPermission,
  speakConfirmation,
  startNativeRecording,
  startWebSpeech,
  stopNativeRecording,
  stopSpeaking,
  stopWebSpeech,
  webSpeechAvailable,
} from '@/lib/voiceSpeech';
import { storage } from '@/lib/storage';

const SPEAK_KEY = 'si_voice_speak_confirm';

export function VoiceCommandHost() {
  const { token, me } = useAuth();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [preview, setPreview] = useState<VoiceCommandResult | null>(null);
  const [result, setResult] = useState<VoiceCommandResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<VoiceRole>(me?.user?.isAdmin ? 'admin' : 'client');
  const [suggestions, setSuggestions] = useState<VoiceSuggestion[]>([]);
  const [history, setHistory] = useState<VoiceHistoryItem[]>([]);
  const [speakEnabled, setSpeakEnabled] = useState(true);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const liveIntent = preview?.intent?.summary || preview?.plan?.title || '';

  const loadMeta = useCallback(async () => {
    try {
      const [sug, hist, speak] = await Promise.all([
        fetchVoiceSuggestions(),
        loadVoiceHistory(),
        storage.getItem(SPEAK_KEY),
      ]);
      setRole(sug.role);
      setSuggestions(sug.suggestions);
      setHistory(hist);
      if (speak === '0') setSpeakEnabled(false);
    } catch (e) {
      setError((e as Error).message || 'Could not load voice commands.');
    }
  }, []);

  useEffect(() => {
    if (open && token) void loadMeta();
  }, [open, token, loadMeta]);

  const interpret = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setPreview(null);
      return;
    }
    try {
      const plan = await runVoiceCommand({ transcript: trimmed, dryRun: true });
      setPreview(plan);
      setError('');
    } catch (e) {
      const err = e as Error & { status?: number };
      setPreview(null);
      setError(err.message || 'Could not interpret that command.');
    }
  }, []);

  useEffect(() => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    if (!transcript.trim()) return undefined;
    previewTimer.current = setTimeout(() => {
      void interpret(transcript);
    }, 450);
    return () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
    };
  }, [transcript, interpret]);

  const stopListening = useCallback(async () => {
    setListening(false);
    if (Platform.OS === 'web' && webSpeechAvailable()) {
      stopWebSpeech();
      return;
    }
    const clip = await stopNativeRecording();
    if (clip.base64) {
      setBusy(true);
      try {
        const spoken = await transcribeVoiceClip({
          audioBase64: clip.base64,
          mimeType: clip.mimeType,
        });
        if (spoken.success && spoken.transcript) {
          setTranscript(spoken.transcript);
        } else if (spoken.error) {
          setError(spoken.error);
        }
      } catch (e) {
        setError((e as Error).message || 'Could not transcribe audio. Type the command instead.');
      } finally {
        setBusy(false);
      }
    }
  }, []);

  const startListening = useCallback(async () => {
    setError('');
    setResult(null);
    const allowed = await requestMicPermission();
    if (!allowed) {
      setError('Microphone permission is required for Voice Commands. You can still type a command.');
      return;
    }
    setListening(true);
    haptic('medium');
    if (Platform.OS === 'web' && webSpeechAvailable()) {
      const started = startWebSpeech(
        (text) => setTranscript(text),
        (message) => setError(message),
      );
      if (!started) {
        setListening(false);
        setError('Speech recognition is not available in this browser. Type the command instead.');
      }
      return;
    }
    try {
      await startNativeRecording();
    } catch (e) {
      setListening(false);
      setError((e as Error).message || 'Could not start recording. Type the command instead.');
    }
  }, []);

  const execute = useCallback(async (dryRun: boolean) => {
    const text = transcript.trim();
    if (!text) {
      setError('Speak or type a command first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = await runVoiceCommand({ transcript: text, dryRun });
      if (dryRun) {
        setPreview(payload);
        setResult(null);
      } else {
        setPreview(payload);
        setResult(payload);
        const next = await pushVoiceHistory({
          id: historyId(),
          transcript: text,
          summary: payload.summary || payload.intent?.summary || 'Command completed',
          intent: payload.intent?.name,
          createdId: payload.createdId,
          deepLink: payload.deepLink,
          at: new Date().toISOString(),
        });
        setHistory(next);
        await speakConfirmation(payload.summary || 'Done.', speakEnabled);
        haptic('success');
      }
    } catch (e) {
      setError((e as Error).message || 'Voice command failed.');
    } finally {
      setBusy(false);
    }
  }, [transcript, speakEnabled]);

  const onRun = useCallback(async () => {
    if (listening) await stopListening();
    const text = transcript.trim();
    if (!text) {
      setError('Speak or type a command first.');
      return;
    }
    let plan: VoiceCommandResult | null = null;
    try {
      plan = await runVoiceCommand({ transcript: text, dryRun: true });
      setPreview(plan);
    } catch (e) {
      setError((e as Error).message || 'Could not interpret that command.');
      return;
    }
    if (plan?.requiresConfirmation) {
      setResult(null);
      return;
    }
    await execute(false);
  }, [listening, stopListening, transcript, execute]);

  const fabVisible = !!token;

  const sheet = useMemo(() => (
    <VoiceCommandSheet
      visible={open}
      role={role}
      listening={listening}
      transcript={transcript}
      liveIntent={liveIntent}
      preview={preview}
      result={result}
      error={error}
      busy={busy}
      suggestions={suggestions}
      history={history}
      speakEnabled={speakEnabled}
      onClose={() => {
        stopSpeaking();
        if (listening) void stopListening();
        setOpen(false);
      }}
      onToggleListen={() => {
        if (listening) void stopListening();
        else void startListening();
      }}
      onChangeTranscript={(text) => {
        setTranscript(text);
        setResult(null);
      }}
      onPreview={() => void execute(true)}
      onRun={() => void onRun()}
      onConfirm={() => void execute(false)}
      onCancelConfirm={() => setPreview(preview ? { ...preview, requiresConfirmation: false } : preview)}
      onPickSuggestion={(prompt) => {
        setTranscript(prompt);
        setResult(null);
      }}
      onReplayHistory={(item) => {
        setTranscript(item.transcript);
        setResult(null);
      }}
      onToggleSpeak={(value) => {
        setSpeakEnabled(value);
        void storage.setItem(SPEAK_KEY, value ? '1' : '0');
      }}
    />
  ), [
    open, role, listening, transcript, liveIntent, preview, result, error, busy,
    suggestions, history, speakEnabled, stopListening, startListening, execute, onRun,
  ]);

  if (!fabVisible) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Pressable
        onPress={() => {
          haptic('medium');
          setOpen(true);
        }}
        style={styles.fab}
        accessibilityLabel="Open Voice Commands"
      >
        <Ionicons name="mic" size={26} color={theme.bg} />
      </Pressable>
      {sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 18,
    bottom: Platform.OS === 'ios' ? 104 : 82,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.accent2,
    shadowColor: '#00d4ff',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 8,
    zIndex: 50,
  },
});
