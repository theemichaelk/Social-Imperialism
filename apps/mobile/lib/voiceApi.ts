import { apiFetch } from '@/lib/api';

export type VoiceRole = 'admin' | 'client';

export type VoiceSuggestion = {
  id: string;
  prompt: string;
  intent: string;
};

export type VoiceIntent = {
  name: string;
  confidence?: number;
  slots?: Record<string, unknown>;
  summary?: string;
  adminOnly?: boolean;
  requiresConfirmation?: boolean;
};

export type VoiceCommandResult = {
  success?: boolean;
  dryRun?: boolean;
  role?: VoiceRole;
  transcript?: string;
  intent?: VoiceIntent;
  plan?: { title?: string; steps?: string[]; brand?: string };
  requiresConfirmation?: boolean;
  createdId?: string | null;
  summary?: string;
  deepLink?: string;
  error?: string;
  code?: string;
  result?: Record<string, unknown>;
};

export type VoiceHistoryItem = {
  id: string;
  transcript: string;
  summary: string;
  intent?: string;
  createdId?: string | null;
  deepLink?: string;
  at: string;
  dryRun?: boolean;
};

export async function fetchVoiceSuggestions(): Promise<{ role: VoiceRole; suggestions: VoiceSuggestion[] }> {
  const res = await apiFetch('/api/mobile/voice/suggestions');
  const role = res.role === 'admin' ? 'admin' : 'client';
  const suggestions = Array.isArray(res.suggestions) ? (res.suggestions as VoiceSuggestion[]) : [];
  return { role, suggestions };
}

export async function transcribeVoiceClip(input: {
  audioBase64?: string;
  mimeType?: string;
  transcript?: string;
}): Promise<{ success: boolean; transcript: string; fallback?: boolean; error?: string; code?: string }> {
  const res = await apiFetch('/api/mobile/voice/transcribe', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return {
    success: res.success === true,
    transcript: typeof res.transcript === 'string' ? res.transcript : '',
    fallback: res.fallback === true,
    error: typeof res.error === 'string' ? res.error : undefined,
    code: typeof res.code === 'string' ? res.code : undefined,
  };
}

export async function runVoiceCommand(input: {
  transcript: string;
  dryRun?: boolean;
}): Promise<VoiceCommandResult> {
  const res = await apiFetch('/api/mobile/voice/command', {
    method: 'POST',
    body: JSON.stringify({
      transcript: input.transcript,
      dryRun: input.dryRun === true,
    }),
  });
  return res as VoiceCommandResult;
}

export function voiceDeepLink(route?: string | null): string {
  if (!route) return '/(tabs)';
  if (route.startsWith('/')) return route;
  return `/${route}`;
}
