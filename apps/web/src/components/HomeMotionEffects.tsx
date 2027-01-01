'use client';

import { useEffect } from 'react';

function parseCounterToken(raw: string) {
  const m = String(raw || '').trim().match(/^([^0-9.-]*)(\d+(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const prefix = m[1] || '';
  const target = Number(m[2]);
  const suffix = m[3] || '';
  const decimals = (m[2].split('.')[1] || '').length;
  if (!Number.isFinite(target)) return null;
  return { prefix, target, suffix, decimals };
}

function animateCounter(el: HTMLElement) {
  if (el.dataset.counted === '1') return;
  const raw = el.dataset.countTo || el.textContent || '';
  const parsed = parseCounterToken(raw);
  if (!parsed) return;
  el.dataset.counted = '1';

  const duration = 1150;
  const start = performance.now();
  const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

  const step = (now: number) => {
    const progress = Math.min(1, (now - start) / duration);
    const val = parsed.target * easeOutExpo(progress);
    const formatted =
      parsed.decimals > 0 ? val.toFixed(parsed.decimals) : String(Math.round(val));
    el.textContent = `${parsed.prefix}${formatted}${parsed.suffix}`;
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      el.textContent = raw;
    }
  };
  requestAnimationFrame(step);
}

/**
 * 60fps GPU-only kinetic motion controller for the Social Imperialism homepage:
 *  - Scroll progress laser rail + ambient orb parallax + scrolled navbar state
 *  - IntersectionObserver + scroll-sweep reveals (zero stuck invisible elements)
 *  - Animated numeric count-ups for KPI tiles, stats bars, and founder highlights
 *  - Delegated 3D perspective tilt + cursor-tracking radial spotlight glow on cards
 *  - Live signal-ping ripple sequencer across platform chips and module cards
 */
export function HomeMotionEffects() {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>('.home-page');
    if (!page) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nav = page.querySelector<HTMLElement>('.home-nav');

    // 1. Scroll progress laser bar + orb parallax + navbar glass elevation
    let rafScroll = 0;
    const updateScroll = () => {
      rafScroll = 0;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const y = window.scrollY || doc.scrollTop || 0;
      const progress = Math.max(0, Math.min(1, y / maxScroll));
      page.style.setProperty('--scroll-progress', progress.toFixed(4));
      if (!prefersReduced) {
        page.style.setProperty('--orb-shift', `${Math.round(y * 0.14)}px`);
      }
      if (nav) {
        nav.classList.toggle('is-scrolled', y > 24);
      }
    };

    const onScroll = () => {
      if (!rafScroll) rafScroll = requestAnimationFrame(updateScroll);
    };

    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    // 2. Delegated 3D perspective tilt + radial spotlight glow on interactive cards
    let activeTiltCard: HTMLElement | null = null;
    const resetTilt = (card: HTMLElement | null) => {
      if (!card) return;
      card.classList.remove('is-tilting');
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    };

    const onPointerMove = (e: PointerEvent) => {
      if (prefersReduced || e.pointerType !== 'mouse') return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('.home-spotlight-card');
      if (activeTiltCard && activeTiltCard !== target) {
        resetTilt(activeTiltCard);
        activeTiltCard = null;
      }
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      target.style.setProperty('--mx', `${Math.round(x)}px`);
      target.style.setProperty('--my', `${Math.round(y)}px`);
      const nx = (x / Math.max(1, rect.width) - 0.5) * 2;
      const ny = (y / Math.max(1, rect.height) - 0.5) * 2;
      target.style.setProperty('--rx', `${(-ny * 5.5).toFixed(2)}deg`);
      target.style.setProperty('--ry', `${(nx * 5.5).toFixed(2)}deg`);
      target.classList.add('is-tilting');
      activeTiltCard = target;
    };

    const onPointerLeave = () => {
      resetTilt(activeTiltCard);
      activeTiltCard = null;
    };

    page.addEventListener('pointermove', onPointerMove, { passive: true });
    page.addEventListener('pointerleave', onPointerLeave, { passive: true });

    if (prefersReduced) {
      return () => {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onScroll);
        page.removeEventListener('pointermove', onPointerMove);
        page.removeEventListener('pointerleave', onPointerLeave);
        if (rafScroll) cancelAnimationFrame(rafScroll);
      };
    }

    // 3. Progressive scroll reveal + fast-scroll sweep (guaranteed 100% visible)
    const revealEls = Array.from(page.querySelectorAll<HTMLElement>('[data-reveal]'));
    const pendingReveals = new Set<HTMLElement>(revealEls);
    const revealNow = (el: HTMLElement) => {
      el.classList.add('is-visible');
      pendingReveals.delete(el);
      el.querySelectorAll<HTMLElement>('[data-count-to]').forEach(animateCounter);
      if (el.hasAttribute('data-count-to')) animateCounter(el);
    };

    const sweepVisibleReveals = () => {
      const limitY = (window.innerHeight || 900) * 1.02;
      pendingReveals.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top <= limitY) {
          revealNow(el);
          io.unobserve(el);
        }
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting || entry.boundingClientRect.top <= (window.innerHeight || 900)) {
            const el = entry.target as HTMLElement;
            revealNow(el);
            io.unobserve(el);
          }
        });
      },
      { rootMargin: '0px 0px 40px 0px', threshold: 0.01 },
    );

    page.classList.add('home-motion-ready');
    revealEls.forEach((el) => io.observe(el));
    sweepVisibleReveals();

    const onScrollSweep = () => {
      if (pendingReveals.size > 0) sweepVisibleReveals();
    };
    window.addEventListener('scroll', onScrollSweep, { passive: true });
    window.addEventListener('resize', onScrollSweep, { passive: true });

    // Observe dynamically mounted/filtered [data-reveal] elements so tabs & filters never stay hidden
    const mo = new MutationObserver(() => {
      page.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-visible)').forEach((el) => {
        if (!pendingReveals.has(el)) {
          pendingReveals.add(el);
          io.observe(el);
        }
      });
      sweepVisibleReveals();
    });
    mo.observe(page, { childList: true, subtree: true });

    // 4. Continuous Live Signal Ripple Sequencer across Platform Chips & Module Cards
    const chips = Array.from(page.querySelectorAll<HTMLElement>('.home-platform-chip'));
    const featureCards = Array.from(page.querySelectorAll<HTMLElement>('.home-feature-card'));
    let chipIdx = 0;
    let featIdx = 0;
    const timeouts: number[] = [];

    const chipTimer = window.setInterval(() => {
      if (document.hidden || chips.length === 0) return;
      const el = chips[chipIdx % chips.length];
      chipIdx += 1;
      el.classList.add('is-signal-ping');
      const t = window.setTimeout(() => el.classList.remove('is-signal-ping'), 950);
      timeouts.push(t);
    }, 850);

    const featTimer = window.setInterval(() => {
      if (document.hidden || featureCards.length === 0) return;
      const el = featureCards[featIdx % featureCards.length];
      featIdx += 1;
      el.classList.add('is-signal-ping');
      const t = window.setTimeout(() => el.classList.remove('is-signal-ping'), 1100);
      timeouts.push(t);
    }, 1150);

    return () => {
      io.disconnect();
      mo.disconnect();
      window.clearInterval(chipTimer);
      window.clearInterval(featTimer);
      timeouts.forEach((t) => window.clearTimeout(t));
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScrollSweep);
      window.removeEventListener('resize', onScrollSweep);
      page.removeEventListener('pointermove', onPointerMove);
      page.removeEventListener('pointerleave', onPointerLeave);
      if (rafScroll) cancelAnimationFrame(rafScroll);
    };
  }, []);

  return (
    <div className="home-scroll-progress-track" aria-hidden="true">
      <div className="home-scroll-progress-bar" />
    </div>
  );
}
