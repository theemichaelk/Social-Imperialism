import type { Clip, CursorPoint, CursorSidecar } from '../types/project';

export interface EvaluatedCursorState {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  visible: boolean;
  scale: number;
  opacity: number;
  activeClicks: Array<{
    x: number;
    y: number;
    button: 'left' | 'right' | 'middle';
    progress: number; // 0..1
  }>;
}

/**
 * Evaluate cursor position at time `t` with optional smoothing (moving window + lingering)
 * and active click animations.
 */
export function evaluateCursorAtTime(
  sidecar: CursorSidecar,
  t: number,
  clip: Clip
): EvaluatedCursorState {
  const pts = sidecar.points;
  const baseScale = clip.cursorScale ?? 1;
  const baseOpacity = clip.cursorOpacity ?? 1;

  if (!pts || pts.length === 0) {
    return { x: 0.5, y: 0.5, visible: false, scale: baseScale, opacity: baseOpacity, activeClicks: [] };
  }

  const smoothingFx = clip.effects.find((e) => e.type === 'cursorSmoothing' && e.enabled);
  const smoothWindow = smoothingFx ? Math.max(0.05, Number(smoothingFx.params.duration ?? 0.35)) : 0;

  let x = pts[0].x;
  let y = pts[0].y;
  let visible = pts[0].visible !== false;

  if (smoothWindow > 0) {
    // Gaussian-weighted temporal smoothing over [t - smoothWindow, t + smoothWindow]
    let wSum = 0;
    let sx = 0;
    let sy = 0;
    const sigma = smoothWindow * 0.45;
    const inv2Sigma2 = 1 / (2 * sigma * sigma);
    for (let i = lowerBound(pts, t - smoothWindow); i < pts.length; i++) {
      const dt = pts[i].t - t;
      if (dt > smoothWindow) break;
      if (dt < -smoothWindow) continue;
      const w = Math.exp(-(dt * dt) * inv2Sigma2);
      sx += pts[i].x * w;
      sy += pts[i].y * w;
      wSum += w;
    }
    if (wSum > 0) {
      x = sx / wSum;
      y = sy / wSum;
    } else {
      const raw = sampleRawCursor(pts, t);
      x = raw.x;
      y = raw.y;
      visible = raw.visible !== false;
    }
  } else {
    const raw = sampleRawCursor(pts, t);
    x = raw.x;
    y = raw.y;
    visible = raw.visible !== false;
  }

  const clickDuration = 0.45;
  const activeClicks = (sidecar.clicks || [])
    .filter((c) => t >= c.t && t <= c.t + clickDuration)
    .map((c) => ({
      x: c.x,
      y: c.y,
      button: c.button,
      progress: (t - c.t) / clickDuration,
    }));

  // Click scale bump
  let scale = baseScale;
  if (activeClicks.length > 0) {
    const p = activeClicks[0].progress;
    const bump = Math.sin(p * Math.PI) * 0.25;
    scale = baseScale * (1 - bump);
  }

  return { x, y, visible, scale, opacity: baseOpacity, activeClicks };
}

/** First index whose timestamp is >= t (points are time-ordered). */
function lowerBound(pts: CursorPoint[], t: number): number {
  let lo = 0;
  let hi = pts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function sampleRawCursor(pts: CursorPoint[], t: number): CursorPoint {
  if (t <= pts[0].t) return pts[0];
  if (t >= pts[pts.length - 1].t) return pts[pts.length - 1];
  // Binary search
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const span = Math.max(1e-6, b.t - a.t);
  const u = (t - a.t) / span;
  return {
    t,
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    visible: a.visible,
  };
}

/** Draw cursor & all active cursor effects (highlight, spotlight, click rings, ripple, vector arrow) */
export function renderCursorOverlay(
  ctx: CanvasRenderingContext2D,
  state: EvaluatedCursorState,
  rectX: number,
  rectY: number,
  rectW: number,
  rectH: number,
  clip: Clip
): void {
  if (!state.visible || state.opacity <= 0.01) return;

  const cx = rectX + state.x * rectW;
  const cy = rectY + state.y * rectH;

  ctx.save();
  ctx.globalAlpha *= state.opacity;

  // 1. Cursor Spotlight (dims everything outside radius)
  const spotlightFx = clip.effects.find((e) => e.type === 'cursorSpotlight' && e.enabled);
  if (spotlightFx) {
    const radius = Number(spotlightFx.params.radius ?? 110);
    const dimOpacity = Number(spotlightFx.params.opacity ?? 0.55);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rectX, rectY, rectW, rectH);
    ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
    ctx.fillStyle = `rgba(0,0,0,${dimOpacity})`;
    ctx.fill('evenodd');
    ctx.restore();
  }

  // 2. Cursor Highlight (glowing yellow/colored halo)
  const highlightFx = clip.effects.find((e) => e.type === 'cursorHighlight' && e.enabled);
  if (highlightFx) {
    const radius = Number(highlightFx.params.radius ?? 36);
    const color = String(highlightFx.params.color ?? '#facc15');
    const alpha = Number(highlightFx.params.opacity ?? 0.45);
    ctx.save();
    ctx.globalAlpha *= alpha;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, color);
    grad.addColorStop(0.75, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Click Rings / Ripple
  const ringsFx = clip.effects.find((e) => e.type === 'cursorClickRings' && e.enabled);
  const rippleFx = clip.effects.find((e) => e.type === 'cursorClickRipple' && e.enabled);
  for (const click of state.activeClicks) {
    const clickX = rectX + click.x * rectW;
    const clickY = rectY + click.y * rectH;
    const p = click.progress;
    if (ringsFx || (!ringsFx && !rippleFx)) {
      const maxR = Number(ringsFx?.params.radius ?? 44);
      const color = String(ringsFx?.params.color ?? (click.button === 'right' ? '#3b82f6' : '#ef4444'));
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, 4 * (1 - p));
      ctx.globalAlpha *= 1 - p;
      ctx.beginPath();
      ctx.arc(clickX, clickY, 6 + maxR * p, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (rippleFx) {
      const maxR = Number(rippleFx.params.radius ?? 56);
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * (1 - p);
      ctx.globalAlpha *= (1 - p) * 0.85;
      ctx.beginPath();
      ctx.arc(clickX, clickY, 4 + maxR * p, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(clickX, clickY, 4 + maxR * Math.max(0, p - 0.18), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Crisp vector cursor arrow (original clean-room path)
  const s = 1.2 * state.scale;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22);
  ctx.lineTo(5.5, 17);
  ctx.lineTo(9.5, 25);
  ctx.lineTo(13, 23.2);
  ctx.lineTo(9, 15.2);
  ctx.lineTo(16, 15.2);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#111827';
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}
