'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '@/lib/utils';

export type AppBlockTheme = 'auto' | 'dark' | 'light' | 'imperial';

export const blockRoot = 'ads-shell';
export const focusRing = 'ads-focus';

export function useAppBlockTheme(theme: AppBlockTheme = 'imperial'): {
  resolved: 'dark' | 'light';
  style: CSSProperties;
} {
  const resolved = theme === 'light' ? 'light' : 'dark';
  const style = useMemo<CSSProperties>(() => {
    if (resolved === 'light') {
      return {
        '--bjork-bg': '#f7f3ea',
        '--bjork-surface': '#fffcf6',
        '--bjork-surface-hover': '#f5efe3',
        '--bjork-surface-active': '#efe7d8',
        '--bjork-panel': '#f8f2e7',
        '--bjork-menu': 'rgba(255, 252, 246, 0.98)',
        '--bjork-field': 'rgba(255, 252, 246, 0.96)',
        '--bjork-field-inset': 'rgba(239, 231, 216, 0.72)',
        '--bjork-text': '#171717',
        '--bjork-text-medium': 'rgba(23, 23, 23, 0.74)',
        '--bjork-text-muted': 'rgba(23, 23, 23, 0.56)',
        '--bjork-text-soft': 'rgba(23, 23, 23, 0.46)',
        '--bjork-text-faint': 'rgba(23, 23, 23, 0.24)',
        '--bjork-border': '#e5dccf',
        '--bjork-border-strong': '#d4c7b4',
        '--bjork-accent': '#0284c7',
        '--bjork-accent-soft': 'rgba(2, 132, 199, 0.12)',
        '--blk-accent-ink': '#0369a1',
        '--blk-accent-fill': 'linear-gradient(135deg, #0ea5e9, #6366f1)',
        '--blk-accent-fill-ink': '#ffffff',
        '--blk-success': '#15803d',
        '--blk-success-soft': 'rgba(21, 128, 61, 0.12)',
        '--blk-warning': '#b45309',
        '--blk-warning-soft': 'rgba(180, 83, 9, 0.12)',
        '--blk-error': '#b91c1c',
        '--blk-error-soft': 'rgba(185, 28, 28, 0.12)',
        '--blk-chart-ghost': '#94a3b8',
      } as CSSProperties;
    }
    // Social Imperialism dark cyber-editorial tokens
    return {
      '--bjork-bg': '#060c1b',
      '--bjork-surface': 'rgba(11, 20, 42, 0.92)',
      '--bjork-surface-hover': 'rgba(22, 36, 70, 0.72)',
      '--bjork-surface-active': 'rgba(56, 189, 248, 0.16)',
      '--bjork-panel': 'rgba(6, 13, 30, 0.96)',
      '--bjork-menu': 'rgba(8, 16, 36, 0.98)',
      '--bjork-field': 'rgba(9, 18, 38, 0.92)',
      '--bjork-field-inset': 'rgba(4, 9, 22, 0.85)',
      '--bjork-text': '#eef6ff',
      '--bjork-text-medium': '#cbd5e1',
      '--bjork-text-muted': '#94a3b8',
      '--bjork-text-soft': '#64748b',
      '--bjork-text-faint': 'rgba(148, 163, 184, 0.25)',
      '--bjork-border': 'rgba(56, 189, 248, 0.18)',
      '--bjork-border-strong': 'rgba(56, 189, 248, 0.42)',
      '--bjork-accent': '#38bdf8',
      '--bjork-accent-soft': 'rgba(56, 189, 248, 0.16)',
      '--blk-accent-ink': '#7dd3fc',
      '--blk-accent-fill': 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 60%, #a855f7 100%)',
      '--blk-accent-fill-ink': '#ffffff',
      '--blk-success': '#34d399',
      '--blk-success-soft': 'rgba(16, 185, 129, 0.16)',
      '--blk-warning': '#fbbf24',
      '--blk-warning-soft': 'rgba(245, 158, 11, 0.16)',
      '--blk-error': '#f87171',
      '--blk-error-soft': 'rgba(239, 68, 68, 0.16)',
      '--blk-chart-ghost': '#64748b',
    } as CSSProperties;
  }, [resolved]);

  return { resolved, style };
}

export function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 0);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

export function useBlockReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

export function useAnnouncer() {
  const [message, setMessage] = useState('');
  const announce = useCallback((text: string) => {
    setMessage('');
    window.setTimeout(() => setMessage(text), 20);
  }, []);
  const region = (
    <span className="ads-sr-only" aria-live="polite" role="status">
      {message}
    </span>
  );
  return { announce, region };
}

export function BlockButton({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
}) {
  return (
    <button
      type="button"
      className={cn(
        'ads-btn',
        variant === 'primary' && 'ads-btn-primary',
        variant === 'ghost' && 'ads-btn-ghost',
        size === 'sm' && 'ads-btn-sm',
        focusRing,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  size = 'md',
  pressed,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: 'sm' | 'md';
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        'ads-icon-btn',
        size === 'sm' && 'ads-icon-btn-sm',
        pressed && 'ads-icon-btn-pressed',
        focusRing,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function InitialsAvatar({ name, size = 28 }: { name: string; size?: number }) {
  const clean = String(name || '?').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const initials = parts.length >= 2
    ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
    : clean.slice(0, 2).toUpperCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
  const palettes = [
    'linear-gradient(135deg,#0ea5e9,#2563eb)',
    'linear-gradient(135deg,#8b5cf6,#ec4899)',
    'linear-gradient(135deg,#10b981,#0d9488)',
    'linear-gradient(135deg,#f59e0b,#ea580c)',
    'linear-gradient(135deg,#06b6d4,#6366f1)',
  ];
  const bg = palettes[Math.abs(hash) % palettes.length];
  return (
    <span
      aria-hidden="true"
      className="ads-avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        background: bg,
      }}
    >
      {initials || '?'}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn('ads-kbd', className)}>{children}</kbd>;
}

export function BlockDrawer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="ads-drawer-overlay" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" className="ads-drawer-backdrop" aria-label="Close navigation" onClick={onClose} />
      <aside className="ads-drawer-panel">{children}</aside>
    </div>
  );
}
