import { Platform } from 'react-native';
import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechWindow = {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

let recording: Audio.Recording | null = null;
let webRecognition: SpeechRecognitionLike | null = null;

export function webSpeechAvailable(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const w = window as unknown as SpeechWindow;
  return typeof w.SpeechRecognition === 'function' || typeof w.webkitSpeechRecognition === 'function';
}

export async function requestMicPermission(): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return webSpeechAvailable();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      return webSpeechAvailable();
    }
  }
  const current = await Audio.getPermissionsAsync();
  if (current.granted) return true;
  const next = await Audio.requestPermissionsAsync();
  return !!next.granted;
}

export async function startNativeRecording(): Promise<void> {
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });
  const rec = new Audio.Recording();
  await rec.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
  await rec.startAsync();
  recording = rec;
}

async function uriToBase64(uri: string): Promise<string | null> {
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function stopNativeRecording(): Promise<{ uri: string | null; base64: string | null; mimeType: string }> {
  if (!recording) return { uri: null, base64: null, mimeType: 'audio/m4a' };
  try {
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    recording = null;
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
    if (!uri) return { uri: null, base64: null, mimeType: 'audio/m4a' };
    const base64 = await uriToBase64(uri);
    return { uri, base64, mimeType: 'audio/m4a' };
  } catch {
    recording = null;
    return { uri: null, base64: null, mimeType: 'audio/m4a' };
  }
}

export function startWebSpeech(onTranscript: (text: string, isFinal: boolean) => void, onError: (message: string) => void): boolean {
  if (!webSpeechAvailable()) return false;
  const w = window as unknown as SpeechWindow;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return false;
  const rec = new Ctor();
  rec.lang = 'en-US';
  rec.interimResults = true;
  rec.continuous = true;
  rec.onresult = (event) => {
    let text = '';
    let isFinal = false;
    for (let i = 0; i < event.results.length; i += 1) {
      const piece = event.results[i]?.[0]?.transcript || '';
      text += piece;
      if (event.results[i]?.isFinal) isFinal = true;
    }
    onTranscript(text.trim(), isFinal);
  };
  rec.onerror = (event) => {
    onError(event.error || 'Speech recognition failed');
  };
  rec.onend = () => {
    webRecognition = null;
  };
  webRecognition = rec;
  rec.start();
  return true;
}

export function stopWebSpeech() {
  try {
    webRecognition?.stop();
  } catch {
    /* already stopped */
  }
  webRecognition = null;
}

export async function speakConfirmation(text: string, enabled: boolean) {
  if (!enabled || !text.trim()) return;
  try {
    Speech.stop();
    Speech.speak(text, { language: 'en-US', rate: 1.0, pitch: 1.0 });
  } catch {
    /* TTS optional */
  }
}

export function stopSpeaking() {
  try {
    Speech.stop();
  } catch {
    /* ignore */
  }
}
