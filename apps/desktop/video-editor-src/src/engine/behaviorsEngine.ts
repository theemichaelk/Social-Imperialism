import type { ClipBehavior, BehaviorPreset } from '../types/project';
import { evaluateEasing } from './easing';

export interface BehaviorTransformDelta {
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  opacity: number;
}

function applyPreset(
  preset: BehaviorPreset,
  progress: number, // 0..1 (for in: 0->1 arrives; for out: 0->1 leaves)
  phase: 'in' | 'during' | 'out',
  direction: ClipBehavior['direction'],
  tSec: number
): BehaviorTransformDelta {
  const out: BehaviorTransformDelta = { dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, opacity: 1 };
  const dirSign = direction === 'left' ? -1 : direction === 'right' ? 1 : direction === 'top' ? -1 : 1;
  const isHoriz = direction === 'left' || direction === 'right';
  const k = phase === 'in' ? 1 - progress : progress;

  if (phase === 'during') {
    switch (preset) {
      case 'pulsate': {
        const s = 1 + 0.08 * Math.sin(tSec * 4.5);
        out.scaleX = s;
        out.scaleY = s;
        break;
      }
      case 'drifting':
        out.dx = Math.sin(tSec * 1.8) * 18;
        out.dy = Math.cos(tSec * 1.4) * 10;
        break;
      case 'tremble':
        out.dx = Math.sin(tSec * 45) * 4;
        out.dy = Math.cos(tSec * 39) * 3;
        break;
      case 'wiggle':
        out.rotationDeg = Math.sin(tSec * 8) * 6;
        break;
      case 'jump':
        out.dy = -Math.abs(Math.sin(tSec * 5)) * 28;
        break;
      default:
        break;
    }
    return out;
  }

  switch (preset) {
    case 'fadeIn':
    case 'fadeOut':
      out.opacity = 1 - k;
      break;
    case 'popUp':
    case 'bounceIn':
    case 'grow': {
      const s = Math.max(0.01, 1 - k);
      out.scaleX = s;
      out.scaleY = s;
      out.opacity = 1 - k * 0.7;
      break;
    }
    case 'shrink': {
      const s = 1 + k * 0.6;
      out.scaleX = s;
      out.scaleY = s;
      out.opacity = 1 - k;
      break;
    }
    case 'sliding':
    case 'flyIn':
    case 'flyOut':
    case 'reveal':
      if (isHoriz) out.dx = dirSign * k * 240;
      else out.dy = dirSign * k * 180;
      out.opacity = 1 - k;
      break;
    case 'drop':
      out.dy = -k * 260;
      out.opacity = 1 - k * 0.8;
      break;
    case 'hinge':
      out.rotationDeg = k * 75;
      out.opacity = 1 - k;
      break;
    case 'explode': {
      const s = 1 + k * 1.4;
      out.scaleX = s;
      out.scaleY = s;
      out.opacity = 1 - k;
      break;
    }
    default:
      break;
  }

  return out;
}

export function evaluateBehaviors(
  behaviors: ClipBehavior[],
  localTime: number,
  clipDuration: number
): BehaviorTransformDelta {
  const total: BehaviorTransformDelta = { dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, opacity: 1 };

  for (const b of behaviors) {
    if (!b.enabled) continue;
    const inDur = Math.min(b.inDuration, clipDuration * 0.45);
    const outDur = Math.min(b.outDuration, clipDuration * 0.45);

    let d: BehaviorTransformDelta | null = null;
    if (b.inStyle !== 'none' && localTime < inDur && inDur > 0.01) {
      const u = evaluateEasing(b.easing, localTime / inDur);
      d = applyPreset(b.inStyle, u, 'in', b.direction, localTime);
    } else if (b.outStyle !== 'none' && localTime > clipDuration - outDur && outDur > 0.01) {
      const u = evaluateEasing(b.easing, (localTime - (clipDuration - outDur)) / outDur);
      d = applyPreset(b.outStyle, u, 'out', b.direction, localTime);
    } else if (b.duringStyle !== 'none') {
      d = applyPreset(b.duringStyle, 0.5, 'during', b.direction, localTime);
    }

    if (d) {
      total.dx += d.dx;
      total.dy += d.dy;
      total.scaleX *= d.scaleX;
      total.scaleY *= d.scaleY;
      total.rotationDeg += d.rotationDeg;
      total.opacity *= d.opacity;
    }
  }

  return total;
}
