'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type ConfirmDialogOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
};

type PendingConfirm = Required<Pick<ConfirmDialogOptions, 'title' | 'message' | 'confirmLabel' | 'cancelLabel' | 'tone'>> & {
  resolve: (value: boolean) => void;
};

let activeListener: ((req: PendingConfirm) => void) | null = null;

/**
 * Accessible, non-blocking in-app confirmation modal replacing native window.confirm().
 */
export function confirmAction(input: ConfirmDialogOptions | string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const opts: ConfirmDialogOptions = typeof input === 'string' ? { message: input } : input;
  const listener = activeListener;
  if (!listener) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    listener({
      title: opts.title || 'Please confirm',
      message: opts.message,
      confirmLabel: opts.confirmLabel || (opts.tone === 'primary' ? 'Confirm' : 'Continue'),
      cancelLabel: opts.cancelLabel || 'Cancel',
      tone: opts.tone || 'danger',
      resolve,
    });
  });
}

export function ConfirmDialogHost() {
  const [queue, setQueue] = useState<PendingConfirm[]>([]);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handler = (req: PendingConfirm) => {
      setQueue((prev) => [...prev, req]);
    };
    activeListener = handler;
    return () => {
      if (activeListener === handler) activeListener = null;
    };
  }, []);

  const current = queue[0] || null;

  const finish = useCallback((accepted: boolean) => {
    setQueue((prev) => {
      const [head, ...rest] = prev;
      if (head) head.resolve(accepted);
      return rest;
    });
  }, []);

  useEffect(() => {
    if (!current) return;
    requestAnimationFrame(() => cancelBtnRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, finish]);

  if (!current) return null;

  const isDanger = current.tone === 'danger';

  return (
    <div
      role="presentation"
      onClick={() => finish(false)}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(6px)',
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="si-confirm-title"
        aria-describedby="si-confirm-message"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 440,
          borderRadius: 14,
          padding: '1.25rem',
          background: 'linear-gradient(180deg, rgba(15, 23, 42, 0.98), rgba(7, 13, 28, 0.98))',
          border: isDanger ? '1px solid rgba(248, 113, 113, 0.45)' : '1px solid rgba(56, 189, 248, 0.4)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
          color: '#f8fafc',
        }}
      >
        <h3 id="si-confirm-title" style={{ margin: '0 0 0.5rem', fontSize: '1rem', fontWeight: 700 }}>
          {current.title}
        </h3>
        <p id="si-confirm-message" style={{ margin: '0 0 1.25rem', fontSize: '0.88rem', lineHeight: 1.5, color: '#cbd5e1' }}>
          {current.message}
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn"
            onClick={() => finish(false)}
          >
            {current.cancelLabel}
          </button>
          <button
            type="button"
            className={isDanger ? 'btn' : 'btn primary'}
            style={isDanger ? {
              background: 'rgba(220, 38, 38, 0.9)',
              borderColor: 'rgba(248, 113, 113, 0.7)',
              color: '#fff',
              fontWeight: 600,
            } : undefined}
            onClick={() => finish(true)}
          >
            {current.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
