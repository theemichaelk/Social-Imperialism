import type { AnimatableParam, EasingType, Keyframe } from '../types/project';

const C1 = 1.70158;
const C2 = C1 * 1.525;
const C3 = C1 + 1;

function bounceOut(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) {
    const u = t - 1.5 / d1;
    return n1 * u * u + 0.75;
  }
  if (t < 2.5 / d1) {
    const u = t - 2.25 / d1;
    return n1 * u * u + 0.9375;
  }
  const u = t - 2.625 / d1;
  return n1 * u * u + 0.984375;
}

export function evaluateEasing(type: EasingType, rawT: number): number {
  const t = Math.max(0, Math.min(1, rawT));
  switch (type) {
    case 'linear':
      return t;
    case 'easeIn':
    case 'easeInCubic':
      return t * t * t;
    case 'easeOut':
    case 'easeOutCubic':
      return 1 - Math.pow(1 - t, 3);
    case 'easeInOut':
    case 'easeInOutCubic':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'easeInQuad':
      return t * t;
    case 'easeOutQuad':
      return 1 - (1 - t) * (1 - t);
    case 'easeInOutQuad':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'easeInQuart':
      return t * t * t * t;
    case 'easeOutQuart':
      return 1 - Math.pow(1 - t, 4);
    case 'easeInOutQuart':
      return t < 0.5 ? 8 * Math.pow(t, 4) : 1 - Math.pow(-2 * t + 2, 4) / 2;
    case 'easeInQuint':
      return Math.pow(t, 5);
    case 'easeOutQuint':
      return 1 - Math.pow(1 - t, 5);
    case 'easeInOutQuint':
      return t < 0.5 ? 16 * Math.pow(t, 5) : 1 - Math.pow(-2 * t + 2, 5) / 2;
    case 'easeInSine':
      return 1 - Math.cos((t * Math.PI) / 2);
    case 'easeOutSine':
      return Math.sin((t * Math.PI) / 2);
    case 'easeInOutSine':
      return -(Math.cos(Math.PI * t) - 1) / 2;
    case 'easeInExpo':
      return t === 0 ? 0 : Math.pow(2, 10 * t - 10);
    case 'easeOutExpo':
      return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    case 'easeInOutExpo':
      if (t === 0) return 0;
      if (t === 1) return 1;
      return t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2;
    case 'easeInCirc':
      return 1 - Math.sqrt(1 - t * t);
    case 'easeOutCirc':
      return Math.sqrt(1 - Math.pow(t - 1, 2));
    case 'easeInOutCirc':
      return t < 0.5
        ? (1 - Math.sqrt(1 - Math.pow(2 * t, 2))) / 2
        : (Math.sqrt(1 - Math.pow(-2 * t + 2, 2)) + 1) / 2;
    case 'easeInBack':
      return C3 * t * t * t - C1 * t * t;
    case 'easeOutBack':
      return 1 + C3 * Math.pow(t - 1, 3) + C1 * Math.pow(t - 1, 2);
    case 'easeInOutBack':
      return t < 0.5
        ? (Math.pow(2 * t, 2) * ((C2 + 1) * 2 * t - C2)) / 2
        : (Math.pow(2 * t - 2, 2) * ((C2 + 1) * (t * 2 - 2) + C2) + 2) / 2;
    case 'easeInOutDoubleExpoSigmoid': {
      const k = 0.7;
      if (t <= 0.5) return Math.pow(2 * t, 1 / (1 - k)) / 2;
      return 1 - Math.pow(2 * (1 - t), 1 / (1 - k)) / 2;
    }
    case 'bounce':
      return bounceOut(t);
    case 'spring': {
      if (t === 0 || t === 1) return t;
      return 1 - Math.exp(-6 * t) * Math.cos(12 * t);
    }
    case 'smoothStep':
      return t * t * (3 - 2 * t);
    default:
      return t;
  }
}

export function evaluateParam(param: AnimatableParam, localTime: number): number {
  const kfs = param.keyframes;
  if (!kfs || kfs.length === 0) return param.value;
  const sorted = kfs.length > 1 ? [...kfs].sort((a, b) => a.time - b.time) : kfs;
  if (localTime <= sorted[0].time) return sorted[0].value;
  if (localTime >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = b.time - a.time;
      if (span <= 1e-6) return b.value;
      const u = (localTime - a.time) / span;
      const eased = evaluateEasing(b.easing, u);
      return a.value + (b.value - a.value) * eased;
    }
  }
  return param.value;
}

export function upsertKeyframe(
  param: AnimatableParam,
  localTime: number,
  value: number,
  easing: EasingType = 'easeInOut'
): AnimatableParam {
  const eps = 0.02;
  const existingIdx = param.keyframes.findIndex((k) => Math.abs(k.time - localTime) < eps);
  const next = [...param.keyframes];
  if (existingIdx >= 0) {
    next[existingIdx] = { ...next[existingIdx], time: localTime, value, easing };
  } else {
    const kf: Keyframe = {
      id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      time: Math.max(0, localTime),
      value,
      easing,
    };
    next.push(kf);
  }
  next.sort((a, b) => a.time - b.time);
  return { ...param, value, keyframes: next };
}

export function removeKeyframeAt(param: AnimatableParam, localTime: number): AnimatableParam {
  const eps = 0.02;
  return {
    ...param,
    keyframes: param.keyframes.filter((k) => Math.abs(k.time - localTime) >= eps),
  };
}

export const ALL_EASINGS: EasingType[] = [
  'linear',
  'easeIn',
  'easeOut',
  'easeInOut',
  'easeInQuad',
  'easeOutQuad',
  'easeInOutQuad',
  'easeInCubic',
  'easeOutCubic',
  'easeInOutCubic',
  'easeInQuart',
  'easeOutQuart',
  'easeInOutQuart',
  'easeInQuint',
  'easeOutQuint',
  'easeInOutQuint',
  'easeInSine',
  'easeOutSine',
  'easeInOutSine',
  'easeInExpo',
  'easeOutExpo',
  'easeInOutExpo',
  'easeInCirc',
  'easeOutCirc',
  'easeInOutCirc',
  'easeInBack',
  'easeOutBack',
  'easeInOutBack',
  'easeInOutDoubleExpoSigmoid',
  'bounce',
  'spring',
  'smoothStep',
];
