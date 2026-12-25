import { storage } from '@/lib/storage';
import type { VoiceHistoryItem } from '@/lib/voiceApi';

const KEY = 'si_voice_command_history';
const MAX = 20;

export async function loadVoiceHistory(): Promise<VoiceHistoryItem[]> {
  try {
    const raw = await storage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export async function pushVoiceHistory(item: VoiceHistoryItem): Promise<VoiceHistoryItem[]> {
  const current = await loadVoiceHistory();
  const next = [item, ...current.filter((row) => row.id !== item.id)].slice(0, MAX);
  await storage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function historyId(): string {
  return `vh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
