'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@/lib/api';

type MotionStyle = {
  id: string;
  name: string;
  category: string;
  renderer: string;
  bgm: string;
  tagline: string;
  bestFor: string[];
  matchedGenres?: string[];
  palette: { bg: string; surface: string; primary: string; accent: string; ink: string };
};

type GenreBeat = {
  kicker: string;
  headline: string;
  withTopic?: string;
  callout: string;
  narration: string;
  metrics: Array<{ label: string; value: number; display: string }>;
};

type GenreOption = {
  id: string;
  name: string;
  sample?: {
    topic: string;
    hook: string;
    physicalBrief: string;
    beats: GenreBeat[];
  };
};

const GENRE_CHOICES: GenreOption[] = [
  { id: 'cinema_narrative', name: 'Cinema / Narrative' },
  { id: 'documentary_essay', name: 'Documentary / Essay' },
  { id: 'breaking_news', name: 'Breaking News' },
  { id: 'product_reviews', name: 'Product Reviews' },
  { id: 'educational_explainer', name: 'Educational / Explainer' },
  { id: 'vlog_lifestyle', name: 'Vlog / Lifestyle' },
  { id: 'how_to_tutorial', name: 'How-To / Tutorial' },
  { id: 'affiliate_direct_response', name: 'Affiliate / Direct-Response' },
  { id: 'marketing_branded', name: 'Marketing / Branded' },
  { id: 'advertising_paid_social', name: 'Advertising / Paid Social' },
];

const PRIMARY_STYLE: Record<string, string> = {
  cinema_narrative: 'noir-dossier-board',
  documentary_essay: 'halftone-editorial',
  breaking_news: 'social-thread-breakdown',
  product_reviews: 'keynote-bento-grid',
  educational_explainer: 'quiz-countdown-hook',
  vlog_lifestyle: 'founder-mrr-milestone',
  how_to_tutorial: 'command-k-spotlight',
  affiliate_direct_response: 'pricing-tier-spotlight',
  marketing_branded: 'spatial-glass-tour',
  advertising_paid_social: 'pattern-interrupt-hook',
};

function fillPreview(text: string, topic: string, styleName: string) {
  return String(text || '')
    .split('{topic}').join(topic)
    .split('{brand}').join('Social Imperialism')
    .split('{style}').join(styleName);
}

function previewFromGenre(
  genre: GenreOption,
  style: MotionStyle | undefined,
  aspectRatio: '9:16' | '16:9',
  durationSec: number,
  topicText: string,
): Storyboard | null {
  const sample = genre.sample;
  if (!sample?.beats?.length) return null;
  const topic = topicText.trim() || sample.topic;
  const useSample = topic === sample.topic;
  const styleName = style?.name || 'Code motion';
  const step = durationSec / 4;
  const scenes: StoryboardScene[] = sample.beats.slice(0, 4).map((beat, i) => ({
    index: i + 1,
    startSec: Number((i * step).toFixed(2)),
    endSec: i === 3 ? durationSec : Number(((i + 1) * step).toFixed(2)),
    kicker: beat.kicker,
    headline: fillPreview(useSample ? beat.headline : (beat.withTopic || beat.headline), topic, styleName),
    callout: fillPreview(beat.callout, topic, styleName),
    narration: fillPreview(beat.narration, topic, styleName),
    camera: (['zoom-in', 'pan-right', 'zoom-out', 'hold'] as const)[i],
    sfx: (['impact', 'whoosh', 'pop', 'chime'] as const)[i],
    metrics: (beat.metrics || []).slice(0, 3),
  }));
  const palette = style?.palette || DEFAULT_STORYBOARD.palette;
  return {
    id: 'cm_preview',
    title: `${topic} · ${styleName}`.slice(0, 96),
    physicalBrief: fillPreview(sample.physicalBrief, topic, styleName),
    topic,
    brandName: 'Social Imperialism',
    genre: genre.name,
    aspectRatio,
    durationSec,
    style: style ? {
      id: style.id,
      name: style.name,
      category: style.category,
      renderer: style.renderer,
      bgm: style.bgm,
      tagline: style.tagline,
    } : DEFAULT_STORYBOARD.style,
    palette,
    scenes,
    events: scenes.map((sc) => ({ t: sc.startSec, sfx: sc.sfx, sceneIndex: sc.index })),
  };
}

type StoryboardScene = {
  index: number;
  startSec: number;
  endSec: number;
  kicker: string;
  headline: string;
  callout: string;
  narration: string;
  camera: string;
  sfx: string;
  metrics: Array<{ label: string; value: number; display: string }>;
};

type Storyboard = {
  id: string;
  title: string;
  physicalBrief: string;
  topic: string;
  brandName: string;
  genre: string;
  aspectRatio: '9:16' | '16:9';
  durationSec: number;
  style: { id: string; name: string; category: string; renderer: string; bgm: string; tagline: string };
  palette: { bg: string; surface: string; primary: string; accent: string; ink: string };
  scenes: StoryboardScene[];
  events: Array<{ t: number; sfx: string; sceneIndex: number }>;
};

type ReadcheckResult = {
  passed: boolean;
  qaScore: number;
  resolution: string;
  checks: {
    safeZonePass: boolean;
    collisionPass: boolean;
    maxTextIoU: number;
    contrastPass: boolean;
    contrastRatio: number;
    motionDeltaPass: boolean;
  };
  issues: string[];
};

type ComplianceResult = {
  originalityScore: number;
  universalScore: number;
  platformsPassed: number;
  totalPlatforms: number;
};

const DEFAULT_STORYBOARD: Storyboard = {
  id: 'cm_preview',
  title: 'One brief. Every network. · Quiz Countdown Hook',
  physicalBrief: 'The viewer sees a glass desk take the card "One brief. Every network." while that same sentence locks onto every network frame, revealing that the library and Video Studio read the same words.',
  topic: 'One brief. Every network.',
  brandName: 'Social Imperialism',
  genre: 'Educational / Explainer',
  aspectRatio: '9:16',
  durationSec: 16,
  style: {
    id: 'quiz-countdown-hook',
    name: 'Quiz Countdown Hook',
    category: 'Viral Shorts & Hooks',
    renderer: 'type-stomp',
    bgm: 'kinetic_drums',
    tagline: 'Ticking radial timer with 3 sharp choices driving comments and replays.',
  },
  palette: { bg: '#0a0f1f', surface: '#15203a', primary: '#a855f7', accent: '#34d399', ink: '#ffffff' },
  scenes: [
    {
      index: 1,
      startSec: 0,
      endSec: 4,
      kicker: '01 · ONE SENTENCE',
      headline: 'One sentence holds the whole brief',
      callout: 'OFFER THEN PROOF THEN ASK',
      narration: 'The line names the offer, then the proof, then the ask.',
      camera: 'zoom-in',
      sfx: 'impact',
      metrics: [
        { label: 'Offer', value: 90, display: 'Named' },
        { label: 'Proof', value: 80, display: 'Named' },
        { label: 'Ask', value: 70, display: 'Named' },
      ],
    },
    {
      index: 2,
      startSec: 4,
      endSec: 8,
      kicker: '02 · SAME WORDS',
      headline: 'Video Studio reads the library',
      callout: 'CUT LINES STAY SILENT',
      narration: 'The export speaks the words you kept. Cut lines stay silent.',
      camera: 'pan-right',
      sfx: 'whoosh',
      metrics: [
        { label: 'Kept lines', value: 100, display: 'Spoken' },
        { label: 'Cut lines', value: 100, display: 'Silent' },
        { label: 'Same brief', value: 100, display: 'Locked' },
      ],
    },
    {
      index: 3,
      startSec: 8,
      endSec: 12,
      kicker: '03 · MOTION THEN WORDS',
      headline: 'The card moves before the caption',
      callout: 'Quiz Countdown Hook',
      narration: 'The picture moves first. The caption lands on the beat.',
      camera: 'zoom-out',
      sfx: 'pop',
      metrics: [
        { label: 'Open', value: 90, display: 'Motion' },
        { label: 'Caption', value: 80, display: 'On beat' },
        { label: 'Style', value: 70, display: 'Lesson' },
      ],
    },
    {
      index: 4,
      startSec: 12,
      endSec: 16,
      kicker: '04 · NEXT CUT',
      headline: 'Open Video Studio and render',
      callout: 'KEEP THE LINES YOU MEAN',
      narration: 'Render the cut. Then open the next one with the same brief.',
      camera: 'hold',
      sfx: 'chime',
      metrics: [
        { label: 'Next step', value: 100, display: 'Render' },
        { label: 'Words', value: 100, display: 'Yours' },
        { label: 'Brand', value: 90, display: 'Locked' },
      ],
    },
  ],
  events: [
    { t: 0, sfx: 'impact', sceneIndex: 1 },
    { t: 4, sfx: 'whoosh', sceneIndex: 2 },
    { t: 8, sfx: 'pop', sceneIndex: 3 },
    { t: 12, sfx: 'chime', sceneIndex: 4 },
  ],
};

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}
function easeOutCubic(x: number) {
  const c = clamp(x, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}
function easeOutBack(x: number) {
  const c = clamp(x, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, font: string): string[] {
  ctx.font = font;
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function playProceduralSfx(audioCtx: AudioContext, dest: AudioNode, sfx: string) {
  const now = audioCtx.currentTime;
  const gain = audioCtx.createGain();
  gain.connect(dest);

  const osc = audioCtx.createOscillator();
  osc.connect(gain);

  if (sfx === 'impact') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.start(now);
    osc.stop(now + 0.27);
  } else if (sfx === 'pop') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.start(now);
    osc.stop(now + 0.17);
  } else if (sfx === 'chime') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(659.25, now + 0.08);
    osc.frequency.setValueAtTime(783.99, now + 0.16);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.start(now);
    osc.stop(now + 0.56);
  } else {
    // whoosh / click / riser
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(sfx === 'riser' ? 920 : 520, now + 0.25);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.start(now);
    osc.stop(now + 0.29);
  }
}

function drawExplainerFrame(
  ctx: CanvasRenderingContext2D,
  spec: Storyboard,
  t: number,
  showSafeZone: boolean,
) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const isPortrait = spec.aspectRatio === '9:16';
  // Scale safe zone cleanly relative to 1080x1920 or 1920x1080
  const sx = W / (isPortrait ? 1080 : 1920);
  const sy = H / (isPortrait ? 1920 : 1080);
  const safe = isPortrait
    ? { x: 120 * sx, y: 288 * sy, w: 765 * sx, h: 960 * sy }
    : { x: 115 * sx, y: 76 * sy, w: 1690 * sx, h: 928 * sy };

  const pal = spec.palette;
  const dur = Math.max(1, spec.durationSec);
  const tt = clamp(t, 0, dur);
  const scene = spec.scenes.find((s) => tt >= s.startSec && tt < s.endSec) || spec.scenes[spec.scenes.length - 1];
  if (!scene) return;

  const localT = Math.max(0, tt - scene.startSec);
  const enter = easeOutCubic(localT / 0.5);

  // 1. Studio backdrop & dynamic atmospheric glow
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  const gx = W * (0.5 + Math.sin(tt * 0.45) * 0.14);
  const gy = H * (0.34 + Math.cos(tt * 0.35) * 0.08);
  const grad = ctx.createRadialGradient(gx, gy, 10, gx, gy, Math.max(W, H) * 0.72);
  grad.addColorStop(0, `${pal.primary}33`);
  grad.addColorStop(0.55, `${pal.accent}16`);
  grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Renderer-specific background texture (halftone dots / noir radar / crisp grid)
  const renderer = spec.style.renderer || 'spatial-glass';
  if (renderer === 'halftone-editorial') {
    ctx.fillStyle = `${pal.ink}14`;
    const sp = Math.max(18, Math.round(28 * sx));
    for (let x = sp; x < W; x += sp) {
      for (let y = sp; y < H; y += sp) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5 * sx, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (renderer === 'noir-dossier') {
    // Sweeping spotlight cone
    const angle = -0.35 + Math.sin(tt * 0.5) * 0.25;
    ctx.save();
    ctx.translate(W * 0.5, -40);
    ctx.rotate(angle);
    const cone = ctx.createLinearGradient(0, 0, 0, H);
    cone.addColorStop(0, `${pal.primary}28`);
    cone.addColorStop(1, 'transparent');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-W * 0.32, H * 1.1);
    ctx.lineTo(W * 0.32, H * 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else {
    ctx.strokeStyle = `${pal.ink}10`;
    ctx.lineWidth = 1;
    const step = Math.max(24, Math.round((isPortrait ? 64 : 72) * sx));
    const shift = (tt * 14 * sx) % step;
    for (let x = -step + shift; x < W; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = -step + shift; y < H; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }

  // 2. Eyebrow Pill inside Safe Zone
  const pad = 12 * sx;
  const eyText = `${scene.kicker} · ${spec.brandName}`.toUpperCase();
  ctx.save();
  ctx.globalAlpha = enter;
  ctx.font = `700 ${Math.round((isPortrait ? 20 : 22) * sx)}px system-ui, -apple-system, sans-serif`;
  const eyW = Math.min(safe.w - pad * 2, ctx.measureText(eyText).width + 36 * sx);
  ctx.beginPath();
  ctx.roundRect(safe.x + pad, safe.y + pad, eyW, 38 * sy, 19 * sy);
  ctx.fillStyle = `${pal.primary}24`;
  ctx.fill();
  ctx.strokeStyle = `${pal.primary}88`;
  ctx.lineWidth = Math.max(1, 1.5 * sx);
  ctx.stroke();
  ctx.fillStyle = pal.primary;
  ctx.textBaseline = 'middle';
  ctx.fillText(eyText, safe.x + pad + 18 * sx, safe.y + pad + 19 * sy);
  ctx.restore();

  // 3. Kinetic Headline
  ctx.save();
  const headFont = `800 ${Math.round((isPortrait ? 44 : 54) * sx)}px system-ui, -apple-system, sans-serif`;
  const headLines = wrapLines(ctx, scene.headline, safe.w - pad * 2.5, headFont).slice(0, 3);
  ctx.font = headFont;
  ctx.fillStyle = pal.ink;
  ctx.textBaseline = 'top';
  headLines.forEach((line, idx) => {
    const lp = easeOutCubic((localT - idx * 0.08) / 0.42);
    ctx.globalAlpha = lp;
    ctx.fillText(line, safe.x + pad, safe.y + 66 * sy + idx * (isPortrait ? 54 : 64) * sy + (1 - lp) * 16 * sy);
  });
  ctx.restore();

  // 4. Parametric Main Visual Stage (8 Renderer Archetypes)
  const vx = safe.x + pad;
  const vy = safe.y + (isPortrait ? 256 : 222) * sy;
  const vw = safe.w - pad * 2;
  const vh = (isPortrait ? 500 : 488) * sy;
  const metrics = scene.metrics?.length ? scene.metrics : DEFAULT_STORYBOARD.scenes[0].metrics;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(vx, vy, vw, vh, 22 * sx);
  ctx.fillStyle = `${pal.surface}ea`;
  ctx.fill();
  ctx.strokeStyle = `${pal.primary}55`;
  ctx.lineWidth = Math.max(1.5, 2 * sx);
  ctx.stroke();

  if (renderer === 'chart-race') {
    const rowH = (vh - 64 * sy) / Math.max(1, metrics.length);
    metrics.forEach((m, i) => {
      const bp = easeOutCubic((localT - 0.16 - i * 0.14) / 0.7);
      const y = vy + 36 * sy + i * rowH;
      ctx.font = `700 ${Math.round(21 * sx)}px system-ui, sans-serif`;
      ctx.fillStyle = pal.ink;
      ctx.textBaseline = 'top';
      ctx.fillText(m.label, vx + 26 * sx, y);
      const barW = vw - 140 * sx;
      const barY = y + 32 * sy;
      ctx.beginPath();
      ctx.roundRect(vx + 26 * sx, barY, barW, 28 * sy, 14 * sy);
      ctx.fillStyle = pal.bg;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(vx + 26 * sx, barY, Math.max(26 * sx, barW * (clamp(m.value, 10, 100) / 100) * bp), 28 * sy, 14 * sy);
      ctx.fillStyle = i % 2 === 0 ? pal.primary : pal.accent;
      ctx.fill();
      ctx.fillStyle = pal.ink;
      ctx.fillText(m.display, vx + 38 * sx + barW, barY + 2 * sy);
    });
  } else if (renderer === 'type-stomp') {
    const sc = 0.84 + 0.16 * easeOutBack(localT / 0.42);
    ctx.save();
    ctx.translate(vx + vw / 2, vy + vh / 2);
    ctx.scale(sc, sc);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bigFont = `900 ${Math.round((isPortrait ? 52 : 70) * sx)}px system-ui, sans-serif`;
    ctx.font = bigFont;
    ctx.fillStyle = pal.primary;
    const stompLines = wrapLines(ctx, scene.callout.toUpperCase(), vw - 60 * sx, bigFont).slice(0, 3);
    stompLines.forEach((ln, idx) => {
      ctx.fillText(ln, 0, (idx - (stompLines.length - 1) / 2) * (isPortrait ? 64 : 80) * sy);
    });
    ctx.restore();
  } else if (renderer === 'vector-flow' || renderer === 'noir-dossier') {
    // Connected animated nodes / red-thread proof pins
    const pts = metrics.map((m, i) => ({
      m,
      x: isPortrait ? vx + vw * (i % 2 === 0 ? 0.34 : 0.66) : vx + vw * (0.2 + i * 0.3),
      y: isPortrait ? vy + vh * (0.22 + i * 0.28) : vy + vh * (i % 2 === 0 ? 0.38 : 0.62),
    }));
    // Connecting animated line
    ctx.strokeStyle = renderer === 'noir-dossier' ? pal.primary : pal.accent;
    ctx.lineWidth = Math.max(2, 3.5 * sx);
    ctx.setLineDash([8 * sx, 6 * sx]);
    ctx.lineDashOffset = -tt * 42 * sx;
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    pts.forEach((pt, i) => {
      const cp = clamp(easeOutBack((localT - 0.15 - i * 0.15) / 0.55), 0, 1);
      const cw = (isPortrait ? 270 : 340) * sx;
      const ch = 104 * sy;
      ctx.save();
      ctx.globalAlpha = cp;
      ctx.beginPath();
      ctx.roundRect(pt.x - cw / 2, pt.y - ch / 2, cw, ch, 16 * sx);
      ctx.fillStyle = pal.bg;
      ctx.fill();
      ctx.strokeStyle = i === 0 ? pal.primary : `${pal.accent}aa`;
      ctx.lineWidth = Math.max(1.5, 2 * sx);
      ctx.stroke();
      ctx.fillStyle = pal.primary;
      ctx.font = `800 ${Math.round(30 * sx)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(pt.m.display, pt.x, pt.y - ch / 2 + 16 * sy);
      ctx.fillStyle = pal.ink;
      ctx.font = `600 ${Math.round(18 * sx)}px system-ui, sans-serif`;
      ctx.fillText(pt.m.label, pt.x, pt.y - ch / 2 + 58 * sy);
      ctx.restore();
    });
  } else {
    // spatial-glass / bento-grid / pricing-orbit / halftone-editorial
    const cols = isPortrait ? 1 : Math.min(3, metrics.length);
    const gap = 16 * sx;
    const cardW = (vw - 44 * sx - (cols - 1) * gap) / cols;
    const cardH = isPortrait
      ? (vh - 44 * sy - (metrics.length - 1) * gap) / metrics.length
      : vh - 112 * sy;

    metrics.forEach((m, i) => {
      const cp = clamp(easeOutBack((localT - 0.16 - i * 0.14) / 0.55), 0, 1);
      const col = isPortrait ? 0 : i % cols;
      const cx = vx + 22 * sx + col * (cardW + gap);
      const cy = isPortrait ? vy + 22 * sy + i * (cardH + gap) : vy + 56 * sy;
      const heroHighlight = renderer === 'pricing-orbit' && i === 1;
      ctx.save();
      ctx.globalAlpha = cp;
      ctx.beginPath();
      ctx.roundRect(cx, cy + (1 - cp) * 20 * sy, cardW, cardH, 16 * sx);
      ctx.fillStyle = heroHighlight ? `${pal.primary}22` : `${pal.bg}dd`;
      ctx.fill();
      ctx.strokeStyle = heroHighlight ? pal.accent : i === 0 ? pal.primary : `${pal.ink}33`;
      ctx.lineWidth = Math.max(1.5, (heroHighlight ? 3 : 2) * sx);
      ctx.stroke();

      ctx.fillStyle = heroHighlight ? pal.accent : pal.primary;
      ctx.font = `800 ${Math.round((isPortrait ? 38 : 48) * sx)}px system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      ctx.fillText(m.display, cx + 20 * sx, cy + 18 * sy);

      ctx.fillStyle = pal.ink;
      ctx.font = `600 ${Math.round((isPortrait ? 20 : 22) * sx)}px system-ui, sans-serif`;
      ctx.fillText(m.label, cx + 20 * sx, cy + (isPortrait ? 72 : 84) * sy);

      // Animated mini progress meter
      const barY = cy + cardH - 24 * sy;
      ctx.beginPath();
      ctx.roundRect(cx + 20 * sx, barY, cardW - 40 * sx, 8 * sy, 4 * sy);
      ctx.fillStyle = `${pal.ink}18`;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(cx + 20 * sx, barY, (cardW - 40 * sx) * (clamp(m.value, 10, 100) / 100) * cp, 8 * sy, 4 * sy);
      ctx.fillStyle = heroHighlight ? pal.accent : pal.primary;
      ctx.fill();
      ctx.restore();
    });

    // Animated cursor indicator for spatial-glass
    if (renderer === 'spatial-glass') {
      const curX = vx + vw * (0.28 + 0.44 * ((Math.sin(tt * 1.4) + 1) / 2));
      const curY = vy + vh * (0.35 + 0.3 * ((Math.cos(tt * 1.1) + 1) / 2));
      ctx.save();
      ctx.fillStyle = pal.ink;
      ctx.beginPath();
      ctx.moveTo(curX, curY);
      ctx.lineTo(curX + 18 * sx, curY + 12 * sy);
      ctx.lineTo(curX + 7 * sx, curY + 15 * sy);
      ctx.lineTo(curX + 4 * sx, curY + 24 * sy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();

  // 5. Kinetic Caption Strip & Progress Bar inside Safe Zone
  const capY = safe.y + safe.h - 108 * sy;
  ctx.beginPath();
  ctx.roundRect(safe.x + pad, capY, safe.w - pad * 2, 86 * sy, 14 * sx);
  ctx.fillStyle = `${pal.surface}f2`;
  ctx.fill();
  ctx.strokeStyle = `${pal.accent}66`;
  ctx.lineWidth = Math.max(1, 1.5 * sx);
  ctx.stroke();

  const capFont = `600 ${Math.round((isPortrait ? 22 : 24) * sx)}px system-ui, sans-serif`;
  ctx.font = capFont;
  ctx.fillStyle = pal.ink;
  ctx.textBaseline = 'middle';
  const capLines = wrapLines(ctx, scene.narration || scene.callout, safe.w - 52 * sx, capFont).slice(0, 2);
  capLines.forEach((ln, idx) => {
    ctx.fillText(ln, safe.x + pad + 18 * sx, capY + (capLines.length === 1 ? 43 * sy : (28 + idx * 28) * sy));
  });

  // Timeline bar
  const prog = clamp(tt / dur, 0, 1);
  ctx.beginPath();
  ctx.roundRect(safe.x + pad, safe.y + safe.h - 10 * sy, safe.w - pad * 2, 6 * sy, 3 * sy);
  ctx.fillStyle = `${pal.ink}22`;
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(safe.x + pad, safe.y + safe.h - 10 * sy, (safe.w - pad * 2) * prog, 6 * sy, 3 * sy);
  ctx.fillStyle = pal.primary;
  ctx.fill();

  // Optional Safe Zone QA Overlay
  if (showSafeZone) {
    ctx.save();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = Math.max(2, 2.5 * sx);
    ctx.setLineDash([10 * sx, 6 * sx]);
    ctx.strokeRect(safe.x, safe.y, safe.w, safe.h);
    ctx.setLineDash([]);
    ctx.fillStyle = '#10b981';
    ctx.font = `700 ${Math.round(16 * sx)}px monospace`;
    ctx.fillText(
      isPortrait ? 'UNIVERSAL 9:16 SAFE ZONE (x:120-885, y:288-1248)' : '16:9 BROADCAST SAFE ZONE (6% MARGIN)',
      safe.x + 8 * sx,
      safe.y - 10 * sy,
    );
    ctx.restore();
  }
}

export function CodeMotionExplainerPanel() {
  const [styles, setStyles] = useState<MotionStyle[]>([]);
  const [genres, setGenres] = useState<GenreOption[]>(GENRE_CHOICES);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [styleId, setStyleId] = useState('quiz-countdown-hook');
  const [genreId, setGenreId] = useState('educational_explainer');
  const [topic, setTopic] = useState('One brief. Every network.');
  const [script, setScript] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [durationSec, setDurationSec] = useState(16);

  const [storyboard, setStoryboard] = useState<Storyboard>(DEFAULT_STORYBOARD);
  const [standaloneHtml, setStandaloneHtml] = useState<string>('');
  const [readcheck, setReadcheck] = useState<ReadcheckResult | null>(null);
  const [compliance, setCompliance] = useState<ComplianceResult | null>(null);

  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [desktopRendering, setDesktopRendering] = useState(false);
  const [status, setStatus] = useState('');
  const [isErr, setIsErr] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadRef = useRef(0);
  const lastBeatRef = useRef(-1);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    invoke<{ success?: boolean; styles?: MotionStyle[]; categories?: string[]; genres?: GenreOption[] }>('get-code-motion-catalog')
      .then((res) => {
        if (Array.isArray(res?.styles) && res.styles.length) setStyles(res.styles);
        if (Array.isArray(res?.categories) && res.categories.length) setCategories(res.categories);
        if (Array.isArray(res?.genres) && res.genres.length) setGenres(res.genres);
      })
      .catch(() => {});
  }, []);

  const filteredStyles = useMemo(() => {
    if (selectedCategory === 'All') return styles;
    return styles.filter((s) => s.category === selectedCategory);
  }, [styles, selectedCategory]);

  const applyGenre = useCallback((nextId: string) => {
    const list = genres.length ? genres : GENRE_CHOICES;
    const g = list.find((x) => x.id === nextId);
    const primaryId = styles.find((s) => s.matchedGenres?.[0] === nextId)?.id || PRIMARY_STYLE[nextId] || styleId;
    const style = styles.find((s) => s.id === primaryId);
    const known = new Set<string>([
      'One brief. Every network.',
      'Automated Social Growth',
      'Why Social Imperialism cuts video production costs by 90%',
    ]);
    list.forEach((row) => {
      if (row.sample?.topic) known.add(row.sample.topic);
    });
    const nextTopic = (!topic.trim() || known.has(topic.trim())) ? (g?.sample?.topic || topic) : topic;
    setGenreId(nextId);
    if (primaryId) setStyleId(primaryId);
    setTopic(nextTopic);
    if (g) {
      const preview = previewFromGenre(g, style, aspectRatio, durationSec, nextTopic);
      if (preview) {
        setStoryboard(preview);
        playheadRef.current = 0;
        setPlayhead(0);
        setPlaying(false);
      }
    }
  }, [genres, styles, styleId, topic, aspectRatio, durationSec]);

  // Redraw canvas whenever storyboard, playhead, or safe zone overlay changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawExplainerFrame(ctx, storyboard, playhead, showSafeZone);
  }, [storyboard, playhead, showSafeZone]);

  // Live 60fps deterministic animation loop + WebAudio procedural SFX triggers
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      let next = playheadRef.current + dt;
      if (next >= storyboard.durationSec) {
        next = 0;
        lastBeatRef.current = -1;
      }
      playheadRef.current = next;
      setPlayhead(next);

      if (sfxEnabled) {
        const sceneIdx = storyboard.scenes.findIndex((s) => next >= s.startSec && next < s.endSec);
        if (sceneIdx >= 0 && sceneIdx !== lastBeatRef.current) {
          lastBeatRef.current = sceneIdx;
          try {
            const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (Ctx) {
              if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
              if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume().catch(() => {});
              playProceduralSfx(audioCtxRef.current, audioCtxRef.current.destination, storyboard.scenes[sceneIdx].sfx || 'whoosh');
            }
          } catch { /* ignore audio policy */ }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing, storyboard, sfxEnabled]);

  const handleGenerate = useCallback(async () => {
    setBusy(true);
    setIsErr(false);
    setStatus('Building deterministic 60fps Code-Motion storyboard + Visual Readcheck QA…');
    try {
      const res = await invoke<{
        success?: boolean;
        storyboard?: Storyboard;
        readcheck?: ReadcheckResult;
        compliance?: ComplianceResult;
        standaloneHtml?: string;
        error?: string;
      }>('generate-code-motion-explainer', {
        topic,
        script,
        styleId,
        genre: genreId,
        aspectRatio,
        durationSec,
      });
      if (!res?.success || !res.storyboard) {
        throw new Error(res?.error || 'Could not generate Code-Motion storyboard');
      }
      setStoryboard(res.storyboard);
      setReadcheck(res.readcheck || null);
      setCompliance(res.compliance || null);
      setStandaloneHtml(res.standaloneHtml || '');
      playheadRef.current = 0;
      lastBeatRef.current = -1;
      setPlayhead(0);
      setPlaying(true);
      setStatus(`Ready! ${res.storyboard.style.name} (${res.readcheck?.qaScore ?? 100}/100 QA, OS ${res.compliance?.originalityScore ?? 100}/100, $0 AI video cost).`);
    } catch (err) {
      setIsErr(true);
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, [topic, script, styleId, genreId, aspectRatio, durationSec]);

  const handleRunReadcheck = useCallback(async () => {
    setIsErr(false);
    try {
      const res = await invoke<ReadcheckResult>('run-code-motion-readcheck', { storyboard });
      setReadcheck(res);
      setStatus(res.passed ? `Visual Readcheck PASSED (${res.qaScore}/100 · IoU ${res.checks.maxTextIoU} · Contrast ${res.checks.contrastRatio}:1).` : `Readcheck flagged ${res.issues.length} item(s).`);
    } catch (err) {
      setIsErr(true);
      setStatus((err as Error).message);
    }
  }, [storyboard]);

  const handleBrowserExport = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setIsErr(true);
      setStatus('In-browser MediaRecorder is unavailable in this browser — use Download Standalone HTML5 or Desktop 1080p Render.');
      return;
    }
    setExporting(true);
    setPlaying(false);
    setIsErr(false);
    setStatus('Recording deterministic HD video + procedural SFX in-browser ($0 cloud cost)…');

    try {
      const videoStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      let exportAudioCtx: AudioContext | null = null;
      let audioDest: MediaStreamAudioDestinationNode | null = null;

      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          exportAudioCtx = new Ctx();
          audioDest = exportAudioCtx.createMediaStreamDestination();
          tracks.push(...audioDest.stream.getAudioTracks());
        }
      } catch { /* video-only fallback */ }

      const combined = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 6_000_000 });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      recorder.start();
      const ctx = canvas.getContext('2d')!;
      const fps = 30;
      const totalFrames = Math.round(storyboard.durationSec * fps);
      let triggeredIdx = -1;

      for (let i = 0; i <= totalFrames; i++) {
        const t = i / fps;
        drawExplainerFrame(ctx, storyboard, t, false);
        setPlayhead(t);
        if (exportAudioCtx && audioDest) {
          const sIdx = storyboard.scenes.findIndex((s) => t >= s.startSec && t < s.endSec);
          if (sIdx >= 0 && sIdx !== triggeredIdx) {
            triggeredIdx = sIdx;
            playProceduralSfx(exportAudioCtx, audioDest, storyboard.scenes[sIdx].sfx || 'whoosh');
          }
        }
        await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
      }

      recorder.stop();
      const blob = await done;
      if (exportAudioCtx) exportAudioCtx.close().catch(() => {});

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${storyboard.style.id}-${storyboard.aspectRatio.replace(':', 'x')}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setStatus(`Exported HD video (${(blob.size / (1024 * 1024)).toFixed(2)} MB) directly in-browser!`);
    } catch (err) {
      setIsErr(true);
      setStatus(`Export error: ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  }, [storyboard]);

  const handleDesktopRender = useCallback(async () => {
    setDesktopRendering(true);
    setIsErr(false);
    setStatus('Running Offline 1080p FFmpeg Batch Render (-14 LUFS EBU R128)…');
    try {
      const res = await invoke<{
        success?: boolean;
        mode?: string;
        note?: string;
        outputs?: { mp4Path?: string | null; wavPath?: string; htmlPath?: string };
        error?: string;
      }>('render-code-motion-mp4', {
        storyboard,
        standaloneHtml,
        readcheck,
        fps: 30,
      });
      if (!res?.success) throw new Error(res?.error || 'Desktop batch render failed');
      setStatus(res.note || `Batch render complete (${res.mode}).`);
    } catch (err) {
      setIsErr(true);
      setStatus((err as Error).message);
    } finally {
      setDesktopRendering(false);
    }
  }, [storyboard, standaloneHtml, readcheck]);

  const handleDownloadHtml = useCallback(() => {
    if (!standaloneHtml) {
      setStatus('Generate a storyboard first to download its deterministic standalone HTML5 bundle.');
      return;
    }
    const blob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${storyboard.style.id}-seekto.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }, [standaloneHtml, storyboard.style.id]);

  const sendToComposer = useCallback(() => {
    const body = [
      storyboard.title,
      '',
      ...storyboard.scenes.map((s) => `[${s.startSec}s-${s.endSec}s] ${s.headline} — ${s.narration}`),
    ].join('\n');
    try {
      sessionStorage.setItem('si_omni_handoff', JSON.stringify({ type: 'compose', draft: body, source: 'code-motion-explainer' }));
    } catch { /* ignore */ }
    window.location.assign('/content-hub');
  }, [storyboard]);

  const canvasW = storyboard.aspectRatio === '9:16' ? 540 : 960;
  const canvasH = storyboard.aspectRatio === '9:16' ? 960 : 540;

  return (
    <section
      aria-label="Imperial Code-Motion Explainer Studio"
      className="card"
      style={{ borderColor: 'rgba(16, 185, 129, 0.35)', display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#34d399', marginBottom: 6 }}>
            IMPERIAL CODE-MOTION EXPLAINER STUDIO · 24 STYLES · $0 AI VIDEO COST
          </span>
          <h3 style={{ margin: '4px 0' }}>Deterministic 60fps Pure-Code Explainer &amp; Visual QA Studio</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Turn any topic or Brand DNA into broadcast-grade <strong>16:9</strong> or <strong>9:16</strong> animated motion graphics with live 60fps Canvas preview, procedural Foley SFX, automated Safe Zone &amp; WCAG Readcheck QA, in-browser HD export, and Desktop 1080p <code>-14 LUFS</code> FFmpeg batch rendering.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="badge" style={{ color: '#38bdf8' }}>Tier 1.5 · $0 Engine</span>
          <span className="badge" style={{ color: '#fbbf24' }}>{styles.length || 24} Broadcast Styles</span>
        </div>
      </div>

      {/* Category Filter + Style Picker */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {['All', ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            className={`btn btn-sm ${selectedCategory === cat ? 'primary' : ''}`}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16, alignItems: 'start' }}>
        {/* Left: Controls & Style Selector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
            Explainer Topic or Hook
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="One brief. Every network."
              className="input"
            />
          </label>

          <label style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
            Optional Script Notes / Proof Numbers
            <textarea
              rows={2}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Paste key bullet points, stats, or offer details (optional)"
              className="input"
            />
          </label>

          <label style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
            Genre
            <select
              value={genreId}
              onChange={(e) => applyGenre(e.target.value)}
              className="input"
              style={{ minHeight: 44 }}
            >
              {(genres.length ? genres : GENRE_CHOICES).map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
            <label style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
              Motion Style ({filteredStyles.length || 24})
              <select
                value={styleId}
                onChange={(e) => setStyleId(e.target.value)}
                className="input"
              >
                {(filteredStyles.length ? filteredStyles : [{ id: styleId, name: 'Quiz Countdown Hook' }]).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
              Aspect Ratio
              <select
                value={aspectRatio}
                onChange={(e) => {
                  const ar = e.target.value as '9:16' | '16:9';
                  setAspectRatio(ar);
                  setStoryboard((prev) => ({ ...prev, aspectRatio: ar }));
                }}
                className="input"
              >
                <option value="9:16">9:16 Vertical (Shorts / Reels / TikTok)</option>
                <option value="16:9">16:9 Landscape (YouTube / LinkedIn)</option>
              </select>
            </label>

            <label style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
              Duration (sec)
              <input
                type="number"
                min={10}
                max={45}
                value={durationSec}
                onChange={(e) => setDurationSec(Math.max(10, Math.min(45, Number(e.target.value) || 16)))}
                className="input"
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary" onClick={handleGenerate} disabled={busy || exporting}>
              {busy ? 'Generating Storyboard…' : 'Generate Code-Motion Explainer ($0)'}
            </button>
            <button type="button" className="btn" onClick={handleRunReadcheck} disabled={busy}>
              Run Visual Readcheck QA
            </button>
          </div>

          {status && (
            <div
              role="status"
              aria-live="polite"
              className="post-card"
              style={{
                margin: 0,
                borderColor: isErr ? 'rgba(248,113,113,0.45)' : 'rgba(16,185,129,0.45)',
                color: isErr ? '#fca5a5' : '#a7f3d0',
                fontSize: 12.5,
              }}
            >
              {status}
            </div>
          )}

          {/* Physical-World Art Direction Brief */}
          <div className="post-card" style={{ margin: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#38bdf8', marginBottom: 4 }}>
              Physical-World Art Direction Brief
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: '#e2e8f0', lineHeight: 1.5 }}>
              {storyboard.physicalBrief}
            </p>
          </div>

          {/* Visual Readcheck QA & Originality Scorecard */}
          {(readcheck || compliance) && (
            <div className="post-card" style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: 8 }}>
              {readcheck && (
                <>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8' }}>Readcheck QA</div>
                    <div style={{ fontSize: 17, fontWeight: 800, color: readcheck.passed ? '#34d399' : '#fbbf24', fontVariantNumeric: 'tabular-nums' }}>
                      {readcheck.qaScore}/100
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8' }}>Text Overlap IoU</div>
                    <div style={{ fontSize: 17, fontWeight: 800, color: readcheck.checks.collisionPass ? '#34d399' : '#f87171', fontVariantNumeric: 'tabular-nums' }}>
                      {readcheck.checks.maxTextIoU.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8' }}>WCAG Contrast</div>
                    <div style={{ fontSize: 17, fontWeight: 800, color: readcheck.checks.contrastPass ? '#34d399' : '#f87171', fontVariantNumeric: 'tabular-nums' }}>
                      {readcheck.checks.contrastRatio}:1
                    </div>
                  </div>
                </>
              )}
              {compliance && (
                <div>
                  <div style={{ fontSize: 10.5, color: '#94a3b8' }}>7-Platform Gate</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
                    {compliance.platformsPassed}/{compliance.totalPlatforms} · OS {compliance.originalityScore}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Scene Beats List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {storyboard.scenes.map((sc) => (
              <button
                key={sc.index}
                type="button"
                onClick={() => {
                  playheadRef.current = sc.startSec + 0.35;
                  setPlayhead(sc.startSec + 0.35);
                }}
                className="post-card"
                style={{
                  margin: 0,
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: playhead >= sc.startSec && playhead < sc.endSec ? '#38bdf8' : 'rgba(148,163,184,0.2)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#7dd3fc', marginBottom: 2 }}>
                  <span>{sc.kicker}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{sc.startSec}s–{sc.endSec}s · SFX: {sc.sfx}</span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>{sc.headline}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Live 60fps Canvas Stage + Timeline Scrubber + Export Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
          <div
            style={{
              width: '100%',
              maxWidth: storyboard.aspectRatio === '9:16' ? 320 : 560,
              borderRadius: 16,
              overflow: 'hidden',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: '#030712',
              boxShadow: '0 20px 44px -16px rgba(0,0,0,0.8)',
            }}
          >
            <canvas
              ref={canvasRef}
              width={canvasW}
              height={canvasH}
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </div>

          {/* Scrubber & Playback Controls */}
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn primary btn-sm"
                onClick={() => setPlaying((p) => !p)}
                disabled={exporting}
              >
                {playing ? 'Pause' : 'Play 60fps'}
              </button>
              <input
                type="range"
                aria-label="Timeline playhead"
                min={0}
                max={storyboard.durationSec}
                step={0.05}
                value={playhead}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  playheadRef.current = v;
                  setPlayhead(v);
                }}
                style={{ flex: 1, minWidth: 120 }}
              />
              <span style={{ fontSize: 12, fontFamily: 'monospace', color: '#7dd3fc', fontVariantNumeric: 'tabular-nums' }}>
                {playhead.toFixed(2)}s / {storyboard.durationSec}s
              </span>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: '#cbd5e1' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={showSafeZone} onChange={(e) => setShowSafeZone(e.target.checked)} />
                Show Safe Zone Guide
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={sfxEnabled} onChange={(e) => setSfxEnabled(e.target.checked)} />
                Procedural Foley SFX
              </label>
            </div>

            {/* Export & Handoff Actions */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn primary btn-sm" onClick={handleBrowserExport} disabled={exporting}>
                {exporting ? 'Recording HD Video…' : 'Export HD Video (In-Browser $0)'}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleDesktopRender} disabled={desktopRendering}>
                {desktopRendering ? 'Rendering 1080p MP4…' : 'Desktop 1080p MP4 (-14 LUFS)'}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleDownloadHtml}>
                Download HTML5 (`seekTo`)
              </button>
              <button type="button" className="btn btn-sm" onClick={sendToComposer}>
                Send to Composer →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
