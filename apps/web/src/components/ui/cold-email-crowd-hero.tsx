'use client';

/* Signal-led social growth hero for Social Imperialism:
   A live crowd walks past, a buying signal locks onto a prospect,
   Imperial AI types a human-sounding first line, a glowing message arcs out,
   and the buyer reply pulses back into the Social Imperialism hub.
   100% locally bundled assets (/peeps/peep-01.svg..peep-20.svg + /logo.png). */
import { useEffect, useRef } from 'react';
import { animate, stagger } from 'motion';
import { NavAnchor } from '@/components/NavAnchor';
import './cold-email-crowd-hero.css';

const PEEPS = Array.from(
  { length: 20 },
  (_, i) => `/peeps/peep-${String(i + 1).padStart(2, '0')}.svg?v=2`,
);

export type Reach = {
  tag: string;
  tc: 'caution' | 'route' | 'plain';
  signal: string;
  lab: string;
  line: string;
  rtag: string;
  rc: 'caution' | 'route' | 'plain';
  reply: string;
};

const DEFAULT_DATA: Reach[] = [
  {
    tag: 'Reddit',
    tc: 'caution',
    signal: 'Founder in r/SaaS asked for a faster social suite',
    lab: 'Imperial AI · Reply',
    line: 'We built a 1-workspace flow for multi-brand teams —',
    rtag: 'Interested',
    rc: 'route',
    reply: 'Timing is perfect — can I test it this week?',
  },
  {
    tag: 'Quora',
    tc: 'route',
    signal: 'High-traffic Q: Best AI social automation tool?',
    lab: 'Human Voice Guard',
    line: 'Here is the 3-step loop saving agencies 10 hrs/wk —',
    rtag: 'Warm Lead',
    rc: 'route',
    reply: 'Just checked your site — do you support agency seats?',
  },
  {
    tag: 'LinkedIn',
    tc: 'plain',
    signal: 'VP Marketing posted about scaling organic leads',
    lab: 'Imperial Smart Memory',
    line: 'Loved your point on keeping founder voice human —',
    rtag: 'Demo Booked',
    rc: 'route',
    reply: 'Let’s do a quick walkthrough Thursday at 2pm!',
  },
  {
    tag: 'X / Twitter',
    tc: 'caution',
    signal: 'Agency owner comparing social schedulers live',
    lab: 'Be-First Monitor',
    line: 'Saw you manage 12 client brands across 5 networks —',
    rtag: 'Question',
    rc: 'plain',
    reply: 'Do you include desktop + live API automation?',
  },
];

export interface ColdEmailCrowdHeroProps {
  brand?: string;
  data?: Reach[];
  className?: string;
  loggedIn?: boolean;
  apiLabel?: string;
  showNav?: boolean;
  theme?: 'imperial' | 'light';
}

export function ColdEmailCrowdHero({
  brand = 'Social Imperialism',
  data = DEFAULT_DATA,
  className = '',
  loggedIn = false,
  apiLabel = 'API LIVE',
  showNav = false,
  theme = 'imperial',
}: ColdEmailCrowdHeroProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const $ = (s: string) => root.querySelector(s) as HTMLElement;
    const frozen = !!navigator.webdriver || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const A: typeof animate | null = frozen ? null : animate;
    let seed = frozen ? 11 : (Math.random() * 1e9) | 0;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

    const fx = $('.fx') as HTMLCanvasElement;
    const g = fx.getContext('2d');
    if (!g) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = root.clientWidth;
    let H = root.clientHeight;
    const size = () => {
      W = root.clientWidth;
      H = root.clientHeight;
      fx.width = W * dpr;
      fx.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(root);

    const AC = getComputedStyle(root).getPropertyValue('--ac').trim() || '56,189,248';
    const AC2 = getComputedStyle(root).getPropertyValue('--ac2').trim() || '16,185,129';
    const COL = `rgb(${AC})`;
    const COL2 = `rgb(${AC2})`;
    const al = (o: number) => `rgba(${AC},${o})`;
    const al2 = (o: number) => `rgba(${AC2},${o})`;
    const isDark = theme !== 'light';

    const getBeaconY = () => {
      const b = $('.beacon');
      return b ? b.offsetTop + b.offsetHeight / 2 : 420;
    };
    const getCrowdBounds = () => {
      const c = $('.crowd');
      return c ? { top: c.offsetTop, h: c.offsetHeight } : { top: 510, h: 350 };
    };

    type Peep = {
      el: HTMLDivElement;
      pe: HTMLElement;
      hp: HTMLElement;
      img: HTMLImageElement;
      t: number;
      depth: number;
      w: number;
      h: number;
      dir: number;
      speed: number;
      x: number;
      v: number;
      state: 'walk' | 'locked' | 'read';
      reached: boolean;
      ph: number;
      f: number;
      bob: number;
      px: number;
    };

    const crowd = $('.crowd');
    const P: Peep[] = [];
    crowd.innerHTML = '';

    const fade = (p: Peep) => (isDark
      ? `blur(${Math.max(0, (72 - p.t) * 0.038).toFixed(2)}px) brightness(${(0.64 + 0.28 * p.depth).toFixed(2)}) saturate(0.82) opacity(${(0.56 + 0.36 * p.depth).toFixed(2)})`
      : `blur(${Math.max(0, (74 - p.t) * 0.045).toFixed(2)}px) contrast(${(0.36 + 0.3 * p.depth).toFixed(2)}) brightness(${(1 / (0.68 + 0.15 * p.depth)).toFixed(2)})`);

    function place(p: Peep, anywhere: boolean) {
      p.t = 31 + rnd() * 54;
      p.depth = (p.t - 31) / 54;
      p.w = 136 + (p.t - 31.8) * 2.45;
      p.h = p.w * 1.35;
      p.dir = rnd() < 0.5 ? 1 : -1;
      p.speed = 104 / (12 + rnd() * 26);
      p.x = anywhere ? -4 + rnd() * 108 : p.dir > 0 ? -10 : 110;
      p.v = 1;
      p.state = 'walk';
      p.reached = false;
      p.ph = rnd() * 6.283;
      p.f = 1.5 + p.speed * 0.22;
      p.bob = 0;
      p.px = (p.x / 100) * W;
      p.el.className = 'pw';
      p.el.style.cssText = `top:${p.t.toFixed(2)}%;width:${p.w.toFixed(1)}px;height:${p.h.toFixed(1)}px;z-index:${p.t | 0}`;
      p.img.src = PEEPS[(rnd() * PEEPS.length) | 0];
      p.img.style.filter = fade(p);
      p.img.style.transform = `scaleX(${p.dir})`;
    }

    const crowdCount = W < 768 ? 24 : 38;
    for (let i = 0; i < crowdCount; i++) {
      const el = document.createElement('div');
      el.innerHTML = '<div class="pe"><div class="hp"><img alt="" draggable="false" decoding="async"><i class="ok"><svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i></div></div>';
      crowd.appendChild(el);
      const pe = el.firstChild as HTMLElement;
      const hp = pe.firstChild as HTMLElement;
      const img = el.querySelector('img') as HTMLImageElement;
      const p = { el, pe, hp, img } as Peep;
      place(p, true);
      P.push(p);
    }

    const head = (p: Peep) => {
      const { top, h } = getCrowdBounds();
      return [p.px, top + (h * p.t) / 100 - p.h / 2 + p.h * 0.3 + p.bob];
    };

    type Slot = {
      tip: HTMLDivElement;
      box: HTMLElement;
      p: Peep | null;
      d?: Reach;
      t0: number;
      st: number;
      ly: number;
      hx: number;
      ty: number;
    };

    const S: Slot[] = [0, 1, 2].map(() => {
      const tip = document.createElement('div');
      tip.className = 'tip';
      tip.innerHTML = '<div class="cen"><div class="tbox"></div></div>';
      root.appendChild(tip);
      return { tip, box: tip.querySelector('.tbox') as HTMLElement, p: null, t0: 0, st: 0, ly: 0, hx: 0, ty: 0 };
    });

    const btile = $('.btile');
    const cbox = $('.cbox');
    const clab = $('.cbox .lab');
    const ctxt = $('.cbox .txt');
    let comp: { d: Reach; t0: number; n: number } | null = null;

    const pop = (el: HTMLElement, on: boolean) => {
      if (A) {
        A(
          el,
          { scale: on ? [0, 1] : [1, 0], opacity: on ? [0, 1] : [1, 0] },
          on ? { type: 'spring', stiffness: 420, damping: 22 } : { duration: 0.2 },
        );
      } else {
        el.style.transform = `scale(${on ? 1 : 0})`;
        el.style.opacity = on ? '1' : '0';
      }
    };

    const flip = (s: Slot) => {
      const d = s.d;
      if (!d) return;
      const set = () => {
        s.box.className = 'tbox reply';
        s.box.innerHTML = `<span class="tg ${d.rc}">${d.rtag}</span>“${d.reply}”`;
      };
      if (A) {
        A(s.box, { rotateX: [0, 90] }, { duration: 0.14, ease: 'easeIn' }).then(() => {
          set();
          A(s.box, { rotateX: [-90, 0] }, { type: 'spring', stiffness: 480, damping: 20 });
        });
      } else {
        set();
      }
    };

    const hop = (p: Peep) => {
      if (A) A(p.hp, { y: [0, -24, 0], scale: [1, 1.06, 1] }, { duration: 0.6, ease: [0.3, 0, 0.3, 1] });
    };
    const bump = (k: number) => {
      if (A) A(btile, { scale: [1, k, 1] }, { duration: 0.45, ease: [0.3, 0, 0.2, 1] });
    };
    const hit = (c: string) => {
      if (frozen) return;
      const e = $(`.${c}`);
      if (!e) return;
      e.classList.remove('hit');
      void e.offsetWidth;
      e.classList.add('hit');
    };

    let side = 1;
    let di = 0;
    let nextAt = 0.6;

    function pick(): Peep | null {
      const act = S.filter((s) => s.p).map((s) => s.p!.px);
      const cx = W / 2;
      const minGap = W < 768 ? 180 : 380;
      const ok = (p: Peep) => {
        if (p.state !== 'walk' || p.reached || p.t < 46) return false;
        const f = p.px + ((p.dir * p.speed) / 100) * W * 2.4;
        return (
          p.px > W * 0.13 &&
          p.px < W * 0.87 &&
          f > W * 0.1 &&
          f < W * 0.9 &&
          Math.abs(p.px - cx) > (W < 768 ? 60 : 120) &&
          act.every((a) => Math.abs(a - p.px) > minGap)
        );
      };
      let c = P.filter(ok);
      const pref = c.filter((p) => (p.px - cx) * side > 0);
      if (pref.length) c = pref;
      if (!c.length) return null;
      side = -side;
      return c[(rnd() * c.length) | 0];
    }

    function start(now: number) {
      const s = S.find((slot) => !slot.p);
      if (!s) { nextAt = now + 0.2; return; }
      const p = pick();
      if (!p) { nextAt = now + 0.3; return; }
      s.p = p;
      s.d = data[di++ % data.length];
      s.t0 = now;
      s.st = 0;
      s.ly = 0;
      nextAt = now + 2.4;
      p.state = 'locked';
      p.el.style.zIndex = '200';
      p.img.style.filter = isDark ? `brightness(1.15) saturate(1.2) drop-shadow(0 0 22px ${al(0.85)})` : 'none';
      p.img.style.transform = `scaleX(${p.dir}) scale(1.08)`;
    }

    const envelope = (x: number, y: number, rot: number, sc: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.scale(sc, sc);
      g.globalAlpha = 1;
      g.setLineDash([]);
      g.shadowColor = al(0.75);
      g.shadowBlur = 18;
      g.fillStyle = isDark ? '#0f172a' : '#fff';
      g.strokeStyle = COL;
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.beginPath();
      g.roundRect(-15, -10.5, 30, 21, 5);
      g.fill();
      g.shadowBlur = 0;
      g.stroke();
      g.beginPath();
      g.moveTo(-12.5, -7.5);
      g.lineTo(0, 2.5);
      g.lineTo(12.5, -7.5);
      g.stroke();
      g.restore();
    };

    function drawReach(s: Slot, a: number, now: number, hx: number, hy: number) {
      const p = s.p!;
      const BY = getBeaconY();
      const P0 = [W / 2, BY];
      const P1 = [(P0[0] + hx) / 2, Math.min(BY, hy) - (26 + Math.abs(hx - P0[0]) * 0.07)];
      const B = (u: number) => {
        const v = 1 - u;
        return [
          v * v * P0[0] + 2 * v * u * P1[0] + u * u * hx,
          v * v * P0[1] + 2 * v * u * P1[1] + u * u * hy,
        ];
      };
      const seg = (u0: number, u1: number, n: number) => {
        g.beginPath();
        for (let i = 0; i <= n; i++) {
          const q = B(u0 + ((u1 - u0) * i) / n);
          if (i) g.lineTo(q[0], q[1]);
          else g.moveTo(q[0], q[1]);
        }
        g.stroke();
      };
      g.strokeStyle = COL;
      g.lineCap = 'round';

      if (a < 3.75) {
        const R = p.w * 0.27;
        const k = Math.min(1, a / 0.5);
        const e = 1 - Math.pow(1 - k, 3);
        g.save();
        g.translate(hx, hy);
        g.rotate(now * 1.2);
        g.globalAlpha = 0.9 * k;
        g.lineWidth = 2;
        g.setLineDash([R * 0.5, R * 0.285]);
        g.beginPath();
        g.arc(0, 0, R * (2.2 - 1.2 * e), 0, 6.2832);
        g.stroke();
        g.restore();
      }
      if (a < 6.2) {
        g.save();
        g.lineWidth = 1.3;
        if (a < 3.75) {
          g.globalAlpha = 0.62;
          g.setLineDash([3, 6]);
          g.lineDashOffset = -now * 24;
          seg(0, Math.min(1, a / 0.6), 28);
        } else {
          g.strokeStyle = COL2;
          g.globalAlpha = 0.45 * Math.min(1, (6.2 - a) / 0.4);
          seg(0, 1, 28);
        }
        g.restore();
      }
      if (a >= 2.9 && a < 3.75) {
        const u = ease((a - 2.9) / 0.85);
        g.save();
        g.shadowColor = al(0.85);
        g.shadowBlur = 16;
        for (let i = 0; i < 14; i++) {
          const u1 = u - (0.46 * i) / 14;
          const u0 = u - (0.46 * (i + 1)) / 14;
          if (u1 <= 0) break;
          const f = 1 - i / 14;
          g.globalAlpha = f * 0.24;
          g.lineWidth = 16 * f;
          seg(Math.max(0, u0), u1, 3);
          g.globalAlpha = f * 0.95;
          g.lineWidth = 6 * f + 1;
          seg(Math.max(0, u0), u1, 3);
        }
        g.restore();
        const q = B(u);
        const q2 = B(Math.min(1, u + 0.02));
        const dx = q2[0] - q[0];
        envelope(
          q[0],
          q[1],
          Math.atan2(q2[1] - q[1], Math.abs(dx) || 1e-6) * (dx >= 0 ? 1 : -1) * 0.6,
          Math.min(1, (a - 2.9) / 0.15),
        );
      }
      if (a >= 3.75 && a < 4.4) {
        const k = (a - 3.75) / 0.65;
        const e = 1 - Math.pow(1 - k, 3);
        g.save();
        g.strokeStyle = COL2;
        g.globalAlpha = 1 - k;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(hx, hy, p.w * 0.2 + e * p.w * 0.32, 0, 6.2832);
        g.stroke();
        g.lineWidth = 2;
        for (let i = 0; i < 10; i++) {
          const an = (i / 10) * 6.2832 + s.t0;
          const r0 = p.w * 0.3 + e * p.w * 0.22;
          const r1 = r0 + 12 * (1 - k);
          g.beginPath();
          g.moveTo(hx + Math.cos(an) * r0, hy + Math.sin(an) * r0);
          g.lineTo(hx + Math.cos(an) * r1, hy + Math.sin(an) * r1);
          g.stroke();
        }
        g.restore();
      }
      if (a >= 5.3 && a < 6) {
        const u = 1 - ease((a - 5.3) / 0.7);
        g.save();
        g.strokeStyle = COL2;
        for (let i = 0; i < 8; i++) {
          const u0 = u + (0.22 * i) / 8;
          const u1 = u + (0.22 * (i + 1)) / 8;
          if (u0 >= 1) break;
          g.globalAlpha = (1 - i / 8) * 0.78;
          g.lineWidth = 3 * (1 - i / 10);
          seg(u0, Math.min(1, u1), 3);
        }
        const q = B(u);
        g.globalAlpha = 1;
        g.shadowColor = al2(0.85);
        g.shadowBlur = 14;
        g.fillStyle = COL2;
        g.beginPath();
        g.arc(q[0], q[1], 6, 0, 6.2832);
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(q[0], q[1], 2.4, 0, 6.2832);
        g.fill();
        g.restore();
      }
    }

    let mx = 0;
    let tmx = 0;
    const onMove = (e: PointerEvent) => {
      tmx = (e.clientX - root.getBoundingClientRect().left) / W - 0.5;
    };
    window.addEventListener('pointermove', onMove);

    function tick(now: number, dt: number, draw: boolean) {
      mx += (tmx - mx) * Math.min(1, dt * 4);
      for (const p of P) {
        const tv = p.state === 'walk' ? 1 : p.state === 'locked' ? 0.45 : 0;
        p.v += (tv - p.v) * Math.min(1, dt * 5);
        p.x += p.dir * p.speed * p.v * dt;
        if ((p.x > 111 || p.x < -11) && p.state === 'walk') place(p, false);
        const s = Math.sin(now * Math.PI * p.f + p.ph);
        p.bob = -Math.abs(s) * (1.5 + 2.5 * p.depth) * p.v;
        p.px = (p.x / 100) * W - mx * p.depth * W * 0.02;
        if (draw) {
          p.pe.style.transform = `translate3d(${(p.px - p.w / 2).toFixed(1)}px,${(-p.h / 2 + p.bob).toFixed(1)}px,0) rotate(${(s * 0.7 * p.v).toFixed(2)}deg)`;
        }
      }
      if (now >= nextAt) start(now);
      if (draw) g.clearRect(0, 0, W, H);
      for (const s of S) {
        if (!s.p || !s.d) continue;
        const a = now - s.t0;
        const p = s.p;
        const d = s.d;
        if (s.st < 1 && a >= 0.9) {
          s.st = 1;
          s.box.className = 'tbox';
          s.box.innerHTML = `<span class="tg ${d.tc}">${d.tag}</span>${d.signal}`;
          pop(s.box, true);
        }
        if (s.st < 2 && a >= 1.8) {
          s.st = 2;
          comp = { d, t0: now, n: -1 };
          clab.textContent = d.lab;
          ctxt.textContent = '';
          pop(cbox, true);
        }
        if (s.st < 3 && a >= 2.9) {
          s.st = 3;
          if (comp && comp.d === d) { pop(cbox, false); comp = null; }
          bump(1.16);
          hit('p1');
        }
        if (s.st < 4 && a >= 3.75) {
          s.st = 4;
          p.state = 'read';
          p.reached = true;
          p.img.style.filter = `brightness(1.14) saturate(1.18) drop-shadow(0 0 22px ${al2(0.85)})`;
          hop(p);
        }
        if (s.st < 5 && a >= 4.45) {
          s.st = 5;
          flip(s);
          hit('p2');
        }
        if (s.st < 6 && a >= 6) {
          s.st = 6;
          bump(1.1);
          p.el.classList.add('done');
        }
        if (s.st < 7 && a >= 6.7) {
          s.st = 7;
          pop(s.box, false);
          p.state = 'walk';
          p.el.style.zIndex = String(p.t | 0);
          p.img.style.transform = `scaleX(${p.dir})`;
          p.img.style.filter = `brightness(1.04) drop-shadow(0 0 12px ${al2(0.6)})`;
        }
        if (a >= 7.1) { s.p = null; continue; }
        if (draw) {
          const [hx, hy] = head(p);
          s.hx = hx;
          s.ty = hy - p.h * 0.21 - 14;
          let lift = 0;
          for (const o of S) {
            if (o !== s && o.p && o.t0 < s.t0 && Math.abs(o.hx - hx) < 350 && Math.abs(o.ty - s.ty) < 46) {
              lift = -46;
            }
          }
          s.ly += (lift - s.ly) * Math.min(1, dt * 8);
          s.tip.style.transform = `translate(${hx.toFixed(1)}px,${(s.ty + s.ly).toFixed(1)}px)`;
          drawReach(s, a, now, hx, hy);
        }
      }
      if (comp) {
        const L = comp.d.line;
        const n = Math.ceil(Math.min(1, (now - comp.t0) / 0.8) * L.length);
        if (n !== comp.n) { comp.n = n; ctxt.textContent = L.slice(0, n); }
      }
    }

    let raf = 0;
    if (frozen) {
      let i = 0;
      for (; i < 1500; i++) {
        tick(i / 60, 1 / 60, false);
        if (i > 420 && S.filter((s) => s.p).length > 1 && S.some((s) => s.p && i / 60 - s.t0 > 3.32 && i / 60 - s.t0 < 3.4)) break;
      }
      tick(i / 60, 0, true);
      $('.p1')?.classList.add('lit');
    } else {
      animate(
        root.querySelectorAll('h1 .w'),
        { opacity: [0, 1], y: [26, 0], filter: ['blur(8px)', 'blur(0px)'] },
        { duration: 0.85, ease: [0.2, 0.7, 0.2, 1], delay: stagger(0.07) },
      );
      animate(
        root.querySelectorAll('.kick-wrap,.lead,.ctas'),
        { opacity: [0, 1], y: [14, 0] },
        { duration: 0.75, ease: [0.2, 0.7, 0.2, 1], delay: stagger(0.09, { startDelay: 0.2 }) },
      );
      animate(btile, { scale: [0, 1] }, { type: 'spring', stiffness: 300, damping: 16, delay: 0.45 });
      animate(crowd, { opacity: [0, 1] }, { duration: 0.85 });

      let last = performance.now();
      let now = 0;
      const loop = (ms: number) => {
        const dt = Math.min(0.25, Math.max(0, (ms - last) / 1000));
        last = ms;
        now += dt;
        tick(now, dt, true);
        raf = requestAnimationFrame(loop);
      };
      loop(last);
    }

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      S.forEach((s) => s.tip.remove());
      crowd.innerHTML = '';
    };
  }, [data, theme]);

  const offline = apiLabel === 'OFFLINE';

  return (
    <section
      ref={ref}
      className={`rch ${theme === 'light' ? 'rch-light' : ''} ${showNav ? 'rch-has-nav' : ''} ${className}`.trim()}
    >
      <div className="bg" aria-hidden="true">
        <i className="b1" />
        <i className="b2" />
        <i className="b3" />
        <i className="b4" />
        <div className="dome" />
        <div className="horizon" />
        <svg className="grain">
          <filter id="rch-n">
            <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves={2} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#rch-n)" />
        </svg>
      </div>

      {showNav && (
        <header className="nav">
          <div className="in">
            <NavAnchor className="brand" href="/">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt={brand} />
              {brand}
            </NavAnchor>
            <nav className="links">
              <a href="#platforms">Platforms</a>
              <a href="#features">Features</a>
              <a href="#how-it-works">How it works</a>
              <a href="#pricing">Pricing</a>
            </nav>
            <div className="acts">
              <NavAnchor className="rbtn" href="/login">Sign in</NavAnchor>
              <NavAnchor className="rbtn pri" href="/subscribe">Get Started</NavAnchor>
            </div>
          </div>
        </header>
      )}

      <div className="hero">
        <div className="kick-wrap">
          <span className={`kick ${offline ? 'offline' : ''}`}>
            <i />
            {apiLabel} · Signal-Led Social Growth
          </span>
        </div>
        <h1>
          <span className="ph p1">
            <span className="w">Social</span> <span className="w">signals</span>
          </span>{' '}
          <span className="w">that</span>{' '}
          <span className="ph p2">
            <em>
              <span className="w">win</span> <span className="w">buyers.</span>
            </em>
          </span>
        </h1>
        <p className="lead">
          {brand} spots live buying conversations across Reddit, Quora, LinkedIn, and X — drafts human-sounding replies powered by Imperial Smart Memory, and schedules your growth from one command center.
        </p>
        <div className="ctas">
          {loggedIn ? (
            <NavAnchor href="/dashboard" className="rbtn pri">Open Dashboard</NavAnchor>
          ) : (
            <NavAnchor href="/subscribe" className="rbtn pri">Get Started</NavAnchor>
          )}
          <NavAnchor href="/download" className="rbtn">Download Desktop</NavAnchor>
          <a href="#showcase" className="rbtn">Watch Demo</a>
        </div>
      </div>

      <div className="crowd" aria-hidden="true" />
      <canvas className="fx" aria-hidden="true" />

      <div className="beacon" aria-hidden="true">
        <div className="btile">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" />
        </div>
      </div>

      <div className="compose" aria-hidden="true">
        <div className="cen">
          <div className="cbox">
            <span className="lab" />
            <span className="txt" />
            <i className="caret" />
          </div>
        </div>
      </div>
    </section>
  );
}

export default ColdEmailCrowdHero;
