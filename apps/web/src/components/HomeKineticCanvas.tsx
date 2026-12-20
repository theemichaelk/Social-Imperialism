'use client';

import { useEffect, useRef } from 'react';

interface NodeDot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hue: string;
  phase: number;
}

interface Comet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

const COLORS = ['56,189,248', '52,211,153', '168,85,247', '251,191,36'];

/**
 * Full-viewport 60fps ambient neural constellation + shooting signal comets canvas
 * for the Social Imperialism homepage. GPU-friendly, pointer-reactive, pauses when hidden
 * or when prefers-reduced-motion is enabled.
 */
export function HomeKineticCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const isLowPower = width < 768 || (typeof navigator !== 'undefined' && navigator.hardwareConcurrency <= 4);
    const count = isLowPower ? 22 : 50;
    const minFrameMs = isLowPower ? 33 : 16; // 30fps battery-friendly cap on mobile/low-power, 60fps on desktop
    let lastDrawAt = 0;
    const nodes: NodeDot[] = Array.from({ length: count }, (_, i) => ({
      x: ((i * 197.3) % 1000) / 1000 * width,
      y: ((i * 353.7) % 1000) / 1000 * height,
      vx: (((i % 7) - 3) * 0.16) || 0.22,
      vy: ((((i * 3) % 7) - 3) * 0.14) || -0.18,
      r: 1.6 + (i % 3) * 0.85,
      hue: COLORS[i % COLORS.length],
      phase: i * 0.7,
    }));

    const comets: Comet[] = [];
    const pointer = { x: -9999, y: -9999, active: false };
    let scrollBoost = 0;
    let lastScrollY = window.scrollY || 0;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };
    const onScroll = () => {
      const y = window.scrollY || 0;
      const dy = y - lastScrollY;
      lastScrollY = y;
      scrollBoost = Math.max(-6, Math.min(6, scrollBoost + dy * 0.025));
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });

    let raf = 0;
    let lastCometAt = 0;
    const linkDist = width < 768 ? 115 : 155;

    const frame = (now: number) => {
      if (document.hidden) {
        raf = requestAnimationFrame(frame);
        return;
      }
      if (now - lastDrawAt < minFrameMs) {
        raf = requestAnimationFrame(frame);
        return;
      }
      lastDrawAt = now;

      ctx.clearRect(0, 0, width, height);
      scrollBoost *= 0.92;

      // Spawn a shooting signal comet every ~2.2 seconds
      if (now - lastCometAt > 2200 && comets.length < 4) {
        lastCometAt = now;
        const fromLeft = Math.random() > 0.5;
        comets.push({
          x: fromLeft ? -40 : width + 40,
          y: Math.random() * height * 0.85,
          vx: (fromLeft ? 1 : -1) * (5.2 + Math.random() * 3.4),
          vy: (Math.random() - 0.3) * 2.4,
          life: 0,
          maxLife: 70 + Math.random() * 40,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
        });
      }

      // Move & draw nodes
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy - scrollBoost * 0.35;

        if (n.x < -20) n.x = width + 20;
        if (n.x > width + 20) n.x = -20;
        if (n.y < -20) n.y = height + 20;
        if (n.y > height + 20) n.y = -20;

        // Gentle cursor attraction
        if (pointer.active) {
          const dx = pointer.x - n.x;
          const dy = pointer.y - n.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 18 && dist < 190) {
            n.x += (dx / dist) * 0.32;
            n.y += (dy / dist) * 0.32;
          }
        }
      }

      // Draw glowing neural filaments between close nodes
      for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j += 1) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < linkDist) {
            const alpha = (1 - d / linkDist) * 0.24;
            ctx.strokeStyle = `rgba(${a.hue},${alpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        // Cursor filament tether
        if (pointer.active) {
          const pd = Math.hypot(pointer.x - a.x, pointer.y - a.y);
          if (pd < 200) {
            const alpha = (1 - pd / 200) * 0.45;
            ctx.strokeStyle = `rgba(56,189,248,${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }

        // Glowing breathing node dot
        const pulse = 0.65 + 0.35 * Math.sin(now * 0.0024 + a.phase);
        ctx.fillStyle = `rgba(${a.hue},${(0.42 + pulse * 0.48).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r * (0.85 + pulse * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw shooting signal comets
      for (let i = comets.length - 1; i >= 0; i -= 1) {
        const c = comets[i];
        c.x += c.vx;
        c.y += c.vy;
        c.life += 1;
        const fade = Math.sin((c.life / c.maxLife) * Math.PI);
        const tailX = c.x - c.vx * 11;
        const tailY = c.y - c.vy * 11;
        const grad = ctx.createLinearGradient(c.x, c.y, tailX, tailY);
        grad.addColorStop(0, `rgba(${c.color},${(0.9 * fade).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${c.color},0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        ctx.fillStyle = `rgba(255,255,255,${(0.95 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (c.life >= c.maxLife) comets.splice(i, 1);
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="home-kinetic-canvas"
      aria-hidden="true"
    />
  );
}
