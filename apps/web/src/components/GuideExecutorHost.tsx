'use client';

import { useEffect, useRef } from 'react';
import { executeGuideActions, pollRemoteGuideActions } from '@/lib/guide_executor';
import { dispatchBrainToast } from '@/lib/liveSupportActions';

const POLL_MS = 25000;

export function GuideExecutorHost() {
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      if (!active || busyRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      busyRef.current = true;
      try {
        const { pending, actions, reply } = await pollRemoteGuideActions();
        if (pending && actions.length) {
          if (reply) dispatchBrainToast(`Imperialism Brain: ${reply.replace(/\*\*/g, '')}`);
          await executeGuideActions(actions);
        }
      } catch {
        /* silent — user may be offline */
      } finally {
        busyRef.current = false;
      }
    };

    tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  return null;
}