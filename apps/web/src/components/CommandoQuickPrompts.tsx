'use client';

import { useState } from 'react';
import Link from 'next/link';
import { OnboardingPipelinePanel } from '@/components/OnboardingPipelinePanel';

export const COMMANDO_QUICK_PROMPTS = [
  "Watch 'AI SEO' and @competitor across X, LinkedIn, Reddit every 30 minutes in draft-first mode",
  'Show my Commando draft queue',
  'Why did Commando not comment on Reddit?',
  'Set up my business',
  'Deconstruct this viral post',
] as const;

/** Quick-prompt suggestions for commando_* actions plus the "Set up my business" onboarding entry. */
export function CommandoQuickPrompts({ onPick }: { onPick?: (prompt: string) => void }) {
  const [setup, setSetup] = useState(false);
  return (
    <div data-testid="commando-quick-prompts" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0', fontSize: 12 }}>
      {COMMANDO_QUICK_PROMPTS.map((p) => (
        <button key={p} type="button" className="btn" onClick={() => (p === 'Set up my business' ? setSetup((v) => !v) : onPick?.(p))}>{p}</button>
      ))}
      <Link href="/engagement" className="btn" style={{ textDecoration: 'none' }}>Engagement Commando</Link>
      {setup && <div style={{ flexBasis: '100%' }}><OnboardingPipelinePanel source="imperialism_brain" /></div>}
    </div>
  );
}

export default CommandoQuickPrompts;
