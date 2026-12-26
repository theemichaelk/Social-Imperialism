'use client';

export const COMMANDO_QUICK_PROMPTS = [] as const;

/** Removed from global chrome per user request; kept as a no-op export for import compatibility. */
export function CommandoQuickPrompts(_props: { onPick?: (prompt: string) => void } = {}) {
  return null;
}

export default CommandoQuickPrompts;
