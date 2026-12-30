/**
 * White-label display names for user-facing UI outside Settings → API Keys.
 * Provider ids stay unchanged so requests keep working; only the visible label changes.
 */
const MODEL_LABELS: Record<string, string> = {
  gemini: 'Imperial AI (default)',
  'openai/gpt-4o': 'Imperial AI Pro',
  'openai/gpt-4o-mini': 'Imperial AI Fast',
  'anthropic/claude-3.5-sonnet': 'Imperial AI Writer',
  'meta-llama/llama-3.1-70b-instruct': 'Imperial AI Open Model',
  'openai-direct': 'Imperial AI Direct',
  'grok-browser': 'Imperial AI (browser session)',
};

const VENDOR_RE = /grok|gemini|openai|gpt|x\.ai|xai|pexels|pixabay|unsplash|openrouter|claude|llama|veo|fal\.ai/i;

export function whiteLabelModelLabel(m: { id: string; label: string }): string {
  if (MODEL_LABELS[m.id]) return MODEL_LABELS[m.id];
  return VENDOR_RE.test(m.label) || VENDOR_RE.test(m.id) ? 'Imperial AI' : m.label;
}

/** Replace provider names inside server-provided status or error text shown to users. */
export function whiteLabelText(text: string): string {
  return String(text || '')
    .replace(/grok\.com/gi, 'the AI site')
    .replace(/\bGrok(\s+Imagine)?\b/gi, 'Imperial AI')
    .replace(/\bGemini\b/gi, 'Imperial AI')
    .replace(/\b(OpenAI|xAI|x\.ai)\b/gi, 'Imperial AI')
    .replace(/\b(Pexels|Pixabay|Unsplash)\b/gi, 'free stock');
}
