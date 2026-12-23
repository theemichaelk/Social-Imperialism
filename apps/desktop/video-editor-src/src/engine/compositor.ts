import type {
  BlendMode,
  CalloutDef,
  CaptionCue,
  CaptionSettings,
  Clip,
  DeviceFrameKind,
  ShaderDef,
  SourceAsset,
  StudioProject,
} from '../types/project';
import { evaluateBehaviors } from './behaviorsEngine';
import { evaluateCursorAtTime, renderCursorOverlay } from './cursorEngine';
import { evaluateParam } from './easing';
import { applyCubeLUTToImageData, createBuiltinLUT, parseCubeLUT, type CubeLUT } from './lutParser';

export interface MediaSourceElementMap {
  videos: Map<string, HTMLVideoElement>;
  images: Map<string, HTMLImageElement>;
}

const lutCache = new Map<string, CubeLUT>();
let pixelScratch: HTMLCanvasElement | null = null;

function getLut(name: string, customLuts: Record<string, string>): CubeLUT | null {
  const key = `${name}:${customLuts[name]?.length ?? 0}`;
  if (lutCache.has(key)) return lutCache.get(key)!;
  if (customLuts[name]) {
    const parsed = parseCubeLUT(customLuts[name], name);
    lutCache.set(key, parsed);
    return parsed;
  }
  if (
    name === 'tealOrange' ||
    name === 'cinematicBW' ||
    name === 'warmSunset' ||
    name === 'coolMatte' ||
    name === 'highContrast'
  ) {
    const built = createBuiltinLUT(name);
    lutCache.set(key, built);
    return built;
  }
  return null;
}

function mapBlendMode(mode: BlendMode): GlobalCompositeOperation {
  switch (mode) {
    case 'multiply':
    case 'screen':
    case 'overlay':
    case 'darken':
    case 'lighten':
    case 'color-dodge':
    case 'color-burn':
    case 'hard-light':
    case 'soft-light':
    case 'difference':
    case 'exclusion':
    case 'hue':
    case 'saturation':
    case 'color':
    case 'luminosity':
      return mode;
    case 'stencil-alpha':
      return 'destination-in';
    case 'silhouette-alpha':
      return 'destination-out';
    case 'linear-dodge':
    case 'lighter-color':
      return 'lighter';
    case 'linear-burn':
    case 'darker-color':
      return 'multiply';
    case 'vivid-light':
    case 'linear-light':
    case 'pin-light':
    case 'hard-mix':
      return 'hard-light';
    case 'subtract':
      return 'difference';
    case 'divide':
      return 'color-dodge';
    default:
      return 'source-over';
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  const n = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 255, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function renderProceduralShader(
  ctx: CanvasRenderingContext2D,
  shader: ShaderDef,
  w: number,
  h: number,
  t: number
): void {
  const s = t * (shader.speed || 1);
  ctx.save();
  switch (shader.kind) {
    case 'auroraGradient':
    case 'sunsetBlush':
    case 'oceanDepths':
    case 'holographic': {
      const angle = s * 0.35;
      const x1 = w * (0.5 + 0.5 * Math.cos(angle));
      const y1 = h * (0.5 + 0.5 * Math.sin(angle));
      const g = ctx.createLinearGradient(w - x1, h - y1, x1, y1);
      g.addColorStop(0, shader.color1);
      g.addColorStop(0.5, shader.color2);
      g.addColorStop(1, shader.color3);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Soft moving aurora ribbons
      ctx.globalAlpha = 0.25;
      for (let i = 0; i < 3; i++) {
        const rx = w * (0.3 + 0.4 * Math.sin(s * 0.5 + i * 2.1));
        const ry = h * (0.3 + 0.4 * Math.cos(s * 0.4 + i * 1.7));
        const rg = ctx.createRadialGradient(rx, ry, 20, rx, ry, Math.max(w, h) * 0.45);
        rg.addColorStop(0, i % 2 === 0 ? shader.color2 : shader.color3);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }
      break;
    }
    case 'fourCornerGradient': {
      const g1 = ctx.createLinearGradient(0, 0, w, h);
      g1.addColorStop(0, shader.color1);
      g1.addColorStop(1, shader.color2);
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 0.6;
      const g2 = ctx.createLinearGradient(w, 0, 0, h);
      g2.addColorStop(0, shader.color3);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'dotGrid':
    case 'dotGridWaves': {
      ctx.fillStyle = shader.color1;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = shader.color2;
      const spacing = 42;
      for (let y = spacing / 2; y < h; y += spacing) {
        for (let x = spacing / 2; x < w; x += spacing) {
          const wave =
            shader.kind === 'dotGridWaves'
              ? Math.sin(x * 0.015 + s * 2) * Math.cos(y * 0.015 + s * 1.5)
              : 0;
          const r = 3.2 + wave * 2.4;
          ctx.beginPath();
          ctx.arc(x, y + wave * 6, Math.max(1, r), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'starfield': {
      ctx.fillStyle = shader.color1;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = shader.color2;
      for (let i = 0; i < 160; i++) {
        const seed = i * 9301 + 49297;
        const sx = ((seed % 1000) / 1000) * w;
        const sy = ((((seed * 3) % 1000) / 1000) * h + s * (20 + (i % 40))) % h;
        const r = 1 + (i % 3) * 0.8;
        ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(s * 2 + i));
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'retroGrid': {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, shader.color1);
      g.addColorStop(0.55, shader.color2);
      g.addColorStop(1, shader.color1);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = shader.color3;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.55;
      const horizon = h * 0.52;
      for (let i = -10; i <= 10; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * 35, horizon);
        ctx.lineTo(w / 2 + i * 240, h);
        ctx.stroke();
      }
      for (let row = 0; row < 12; row++) {
        const p = ((row / 12 + (s * 0.25) % (1 / 12)) % 1);
        const y = horizon + Math.pow(p, 2) * (h - horizon);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      break;
    }
    case 'waterRipple': {
      ctx.fillStyle = shader.color1;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = shader.color2;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const r = ((s * 90 + i * 110) % (Math.max(w, h) * 0.8));
        ctx.globalAlpha = Math.max(0, 1 - r / (Math.max(w, h) * 0.8)) * 0.5;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

function renderDeviceFrame(
  ctx: CanvasRenderingContext2D,
  frame: DeviceFrameKind,
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (frame === 'none') return;
  ctx.save();
  if (frame === 'laptop') {
    const pad = Math.min(w, h) * 0.04;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = pad;
    drawRoundedRectPath(ctx, x - pad / 2, y - pad / 2, w + pad, h + pad, 18);
    ctx.stroke();
    // Base deck
    ctx.fillStyle = '#475569';
    drawRoundedRectPath(ctx, x - w * 0.09, y + h + pad * 0.5, w * 1.18, pad * 0.85, 8);
    ctx.fill();
  } else if (frame === 'desktop') {
    const pad = Math.min(w, h) * 0.035;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = pad;
    drawRoundedRectPath(ctx, x - pad / 2, y - pad / 2, w + pad, h + pad, 14);
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.fillRect(x + w * 0.44, y + h + pad, w * 0.12, h * 0.1);
    drawRoundedRectPath(ctx, x + w * 0.34, y + h + pad + h * 0.09, w * 0.32, pad * 0.6, 6);
    ctx.fill();
  } else if (frame === 'phone') {
    const pad = Math.min(w, h) * 0.05;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = pad;
    drawRoundedRectPath(ctx, x - pad / 2, y - pad / 2, w + pad, h + pad, 36);
    ctx.stroke();
    // Dynamic island notch
    ctx.fillStyle = '#020617';
    drawRoundedRectPath(ctx, x + w * 0.36, y + pad * 0.25, w * 0.28, pad * 0.5, 10);
    ctx.fill();
  }
  ctx.restore();
}

function renderCallout(
  ctx: CanvasRenderingContext2D,
  callout: CalloutDef,
  localTime: number,
  mainCanvas: HTMLCanvasElement
): void {
  const w = callout.width;
  const h = callout.height;
  const x = -w / 2;
  const y = -h / 2;

  ctx.save();
  switch (callout.shape) {
    case 'blurRegion': {
      // Real backdrop blur: re-draw the composited frame (everything beneath this callout) through a
      // blur filter, clipped to the callout shape.
      ctx.save();
      drawRoundedRectPath(ctx, x, y, w, h, callout.cornerRadius);
      ctx.clip();
      const m = ctx.getTransform();
      const deviceScale = Math.hypot(m.a, m.b) || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowColor = 'transparent';
      ctx.filter = `blur(${((callout.blurStrength ?? 18) * deviceScale).toFixed(1)}px)`;
      ctx.drawImage(mainCanvas, 0, 0);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, x, y, w, h, callout.cornerRadius);
      ctx.stroke();
      break;
    }
    case 'pixelateRegion': {
      // Real mosaic: downscale the composited frame then upscale with smoothing disabled, clipped to the callout.
      ctx.save();
      drawRoundedRectPath(ctx, x, y, w, h, callout.cornerRadius);
      ctx.clip();
      const pm = ctx.getTransform();
      const cell = Math.max(4, (callout.pixelSize ?? 16) * (Math.hypot(pm.a, pm.b) || 1));
      const cw = mainCanvas.width;
      const ch = mainCanvas.height;
      const tw = Math.max(1, Math.ceil(cw / cell));
      const th = Math.max(1, Math.ceil(ch / cell));
      if (!pixelScratch) pixelScratch = document.createElement('canvas');
      pixelScratch.width = tw;
      pixelScratch.height = th;
      const pctx = pixelScratch.getContext('2d');
      if (pctx) {
        pctx.imageSmoothingEnabled = true;
        pctx.clearRect(0, 0, tw, th);
        pctx.drawImage(mainCanvas, 0, 0, tw, th);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowColor = 'transparent';
        ctx.filter = 'none';
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(pixelScratch, 0, 0, tw, th, 0, 0, tw * cell, th * cell);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, x, y, w, h, callout.cornerRadius);
      ctx.stroke();
      break;
    }
    case 'highlighter': {
      ctx.fillStyle = callout.fillColor || 'rgba(250, 204, 21, 0.45)';
      drawRoundedRectPath(ctx, x, y, w, h, callout.cornerRadius);
      ctx.fill();
      break;
    }
    case 'spotlight': {
      ctx.strokeStyle = callout.strokeColor || '#facc15';
      ctx.lineWidth = Math.max(3, callout.strokeWidth);
      ctx.shadowColor = callout.strokeColor || '#facc15';
      ctx.shadowBlur = 18;
      drawRoundedRectPath(ctx, x, y, w, h, callout.cornerRadius);
      ctx.stroke();
      break;
    }
    case 'rectangle':
    case 'roundedRect': {
      ctx.fillStyle = callout.fillColor;
      drawRoundedRectPath(ctx, x, y, w, h, callout.shape === 'rectangle' ? 0 : callout.cornerRadius);
      ctx.fill();
      if (callout.strokeWidth > 0) {
        ctx.strokeStyle = callout.strokeColor;
        ctx.lineWidth = callout.strokeWidth;
        ctx.stroke();
      }
      break;
    }
    case 'ellipse': {
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = callout.fillColor;
      ctx.fill();
      if (callout.strokeWidth > 0) {
        ctx.strokeStyle = callout.strokeColor;
        ctx.lineWidth = callout.strokeWidth;
        ctx.stroke();
      }
      break;
    }
    case 'speechBubble': {
      const r = callout.cornerRadius || 16;
      const bodyH = h * 0.8;
      drawRoundedRectPath(ctx, x, y, w, bodyH, r);
      ctx.fillStyle = callout.fillColor;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + w * 0.25, y + bodyH - 2);
      ctx.lineTo(x + w * 0.15, y + h);
      ctx.lineTo(x + w * 0.42, y + bodyH - 2);
      ctx.closePath();
      ctx.fill();
      if (callout.strokeWidth > 0) {
        ctx.strokeStyle = callout.strokeColor;
        ctx.lineWidth = callout.strokeWidth;
        drawRoundedRectPath(ctx, x, y, w, bodyH, r);
        ctx.stroke();
      }
      break;
    }
    case 'arrow':
    case 'sketchArrow': {
      const progress =
        callout.shape === 'sketchArrow'
          ? Math.min(1, localTime / Math.max(0.1, callout.drawTime ?? 0.6))
          : 1;
      const endX = x + w * progress;
      ctx.strokeStyle = callout.strokeColor || '#38bdf8';
      ctx.lineWidth = Math.max(5, callout.strokeWidth);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(endX, 0);
      ctx.stroke();
      if (progress > 0.7) {
        ctx.beginPath();
        ctx.moveTo(endX - 24, -18);
        ctx.lineTo(endX, 0);
        ctx.lineTo(endX - 24, 18);
        ctx.stroke();
      }
      break;
    }
    case 'line': {
      ctx.strokeStyle = callout.strokeColor || '#38bdf8';
      ctx.lineWidth = Math.max(4, callout.strokeWidth);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + w, 0);
      ctx.stroke();
      break;
    }
    case 'sketchRect':
    case 'sketchCircle': {
      const progress = Math.min(1, localTime / Math.max(0.1, callout.drawTime ?? 0.7));
      ctx.strokeStyle = callout.strokeColor || '#ef4444';
      ctx.lineWidth = Math.max(5, callout.strokeWidth);
      ctx.lineCap = 'round';
      const perim = callout.shape === 'sketchCircle' ? Math.PI * (w + h) * 0.5 : 2 * (w + h);
      ctx.setLineDash([perim * progress, perim]);
      if (callout.shape === 'sketchCircle') {
        ctx.beginPath();
        ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        drawRoundedRectPath(ctx, x, y, w, h, 8);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      break;
    }
    case 'keystroke': {
      const keys = (callout.keystrokeCombo || callout.text || 'Ctrl + K').split('+').map((k) => k.trim());
      const keyW = 92;
      const gap = 16;
      const totalW = keys.length * keyW + (keys.length - 1) * gap;
      let kx = -totalW / 2;
      ctx.font = `bold ${Math.min(28, callout.fontSize)}px ${callout.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const k of keys) {
        drawRoundedRectPath(ctx, kx, -34, keyW, 68, 12);
        ctx.fillStyle = '#1f2937';
        ctx.fill();
        ctx.strokeStyle = '#9ca3af';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#f9fafb';
        ctx.fillText(k, kx + keyW / 2, 0);
        kx += keyW + gap;
      }
      ctx.restore();
      return;
    }
    case 'lowerThird': {
      const accentW = 10;
      const barColor = callout.strokeColor && callout.strokeColor !== 'transparent' ? callout.strokeColor : '#f5c04a';
      drawRoundedRectPath(ctx, x, y, w, h, callout.cornerRadius || 12);
      ctx.fillStyle = callout.fillColor || 'rgba(10, 19, 44, 0.9)';
      ctx.fill();
      ctx.fillStyle = barColor;
      drawRoundedRectPath(ctx, x, y, accentW, h, 4);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = callout.textColor || '#ffffff';
      ctx.font = `${callout.fontWeight} ${callout.fontSize}px ${callout.fontFamily}`;
      const hasSub = Boolean(callout.subtitle && callout.subtitle.trim());
      ctx.fillText(callout.text || 'Speaker Name', x + accentW + 20, hasSub ? -h * 0.16 : 0, Math.max(80, w - accentW - 36));
      if (hasSub) {
        ctx.fillStyle = barColor;
        ctx.font = `600 ${Math.max(16, Math.round(callout.fontSize * 0.56))}px ${callout.fontFamily}`;
        ctx.fillText(callout.subtitle!, x + accentW + 20, h * 0.22, Math.max(80, w - accentW - 36));
      }
      ctx.restore();
      return;
    }
    case 'progressBar': {
      const r = Math.min(h / 2, callout.cornerRadius || h / 2);
      const progress = Math.max(0.04, Math.min(1, localTime / Math.max(0.1, callout.drawTime ?? 4)));
      drawRoundedRectPath(ctx, x, y, w, h, r);
      ctx.fillStyle = callout.fillColor || 'rgba(15, 23, 42, 0.72)';
      ctx.fill();
      drawRoundedRectPath(ctx, x, y, Math.max(r * 2, w * progress), h, r);
      ctx.fillStyle = callout.strokeColor || '#38bdf8';
      ctx.fill();
      ctx.restore();
      return;
    }
    case 'badge': {
      const r = Math.min(h / 2, callout.cornerRadius || h / 2);
      drawRoundedRectPath(ctx, x, y, w, h, r);
      ctx.fillStyle = callout.fillColor || '#ef4444';
      ctx.fill();
      if (callout.strokeWidth > 0 && callout.strokeColor !== 'transparent') {
        ctx.strokeStyle = callout.strokeColor;
        ctx.lineWidth = callout.strokeWidth;
        ctx.stroke();
      }
      break;
    }
    case 'text':
    case 'dynamicCaption':
    default:
      break;
  }

  // Draw text inside shapes/text callouts
  if (
    callout.text &&
    !['blurRegion', 'pixelateRegion', 'highlighter', 'spotlight', 'arrow', 'sketchArrow', 'line', 'sketchRect', 'sketchCircle', 'lowerThird', 'progressBar'].includes(
      callout.shape
    )
  ) {
    ctx.fillStyle = callout.textColor || '#ffffff';
    ctx.font = `${callout.fontWeight} ${callout.fontSize}px ${callout.fontFamily}`;
    const align = callout.textAlign || 'center';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const lines = callout.text.split('\n');
    const lineH = callout.fontSize * 1.25;
    const startY = -((lines.length - 1) * lineH) / 2;
    const textX = align === 'left' ? x + 20 : align === 'right' ? x + w - 20 : 0;
    lines.forEach((line, idx) => {
      ctx.fillText(line, textX, startY + idx * lineH, Math.max(60, w - 24));
    });
  }
  ctx.restore();
}

function applyPixelEffects(
  tempCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: Clip,
  customLuts: Record<string, string>
) {
  const chromaFx = clip.effects.find((e) => e.type === 'chromaKey' && e.enabled);
  const bgRemFx = clip.effects.find((e) => e.type === 'backgroundRemoval' && e.enabled);
  const lutFx = clip.effects.find((e) => e.type === 'colorLut' && e.enabled);
  const colorizeFx = clip.effects.find((e) => e.type === 'colorize' && e.enabled);
  if (!chromaFx && !bgRemFx && !lutFx && !colorizeFx) return;

  const imgData = tempCtx.getImageData(0, 0, w, h);
  const px = imgData.data;

  if (chromaFx || bgRemFx) {
    const keyHex = String(chromaFx?.params.color ?? '#00ff00');
    const [kr, kg, kb] = hexToRgb(keyHex);
    const tol = Number(chromaFx?.params.tolerance ?? 0.28) * 441.67;
    const soft = Math.max(1, Number(chromaFx?.params.softness ?? 0.12) * 441.67);
    const invert = Boolean(chromaFx?.params.invert);

    // If backgroundRemoval is used without chromaKey, sample corner color as background heuristic
    let br = kr,
      bg = kg,
      bb = kb;
    if (!chromaFx && bgRemFx) {
      br = px[0];
      bg = px[1];
      bb = px[2];
    }

    for (let i = 0; i < px.length; i += 4) {
      const dr = px[i] - br;
      const dg = px[i + 1] - bg;
      const db = px[i + 2] - bb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      let alpha = 1;
      if (dist < tol) alpha = 0;
      else if (dist < tol + soft) alpha = (dist - tol) / soft;
      if (invert) alpha = 1 - alpha;
      px[i + 3] = Math.round(px[i + 3] * alpha);
    }
  }

  if (lutFx) {
    const lutName = String(lutFx.params.lutName ?? 'tealOrange');
    const intensity = Number(lutFx.params.intensity ?? 1);
    const lut = getLut(lutName, customLuts);
    if (lut) {
      applyCubeLUTToImageData(imgData, lut, intensity);
    }
  }

  if (colorizeFx) {
    const [cr, cg, cb] = hexToRgb(String(colorizeFx.params.color ?? '#38bdf8'));
    const amt = Math.max(0, Math.min(1, Number(colorizeFx.params.amount ?? 0.5)));
    for (let i = 0; i < px.length; i += 4) {
      const lum = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
      px[i] = Math.round(px[i] * (1 - amt) + cr * lum * amt);
      px[i + 1] = Math.round(px[i + 1] * (1 - amt) + cg * lum * amt);
      px[i + 2] = Math.round(px[i + 2] * (1 - amt) + cb * lum * amt);
    }
  }

  tempCtx.putImageData(imgData, 0, 0);
}

function renderCaptionsOverlay(
  ctx: CanvasRenderingContext2D,
  captions: CaptionCue[],
  settings: CaptionSettings,
  time: number,
  w: number,
  h: number
): void {
  if (!settings.enabled || settings.mode === 'disabled') return;
  const active = captions.find((c) => time >= c.start && time <= c.end);
  if (!active) return;

  ctx.save();
  const cy = h * settings.positionY;
  ctx.font = `700 ${settings.fontSize}px ${settings.fontFamily}`;
  ctx.textBaseline = 'middle';

  if (settings.mode === 'classic' || !active.words || active.words.length === 0) {
    const metrics = ctx.measureText(active.text);
    const padX = 24;
    const padY = 14;
    const boxW = Math.min(w * 0.88, metrics.width + padX * 2);
    const boxH = settings.fontSize + padY * 2;
    drawRoundedRectPath(ctx, (w - boxW) / 2, cy - boxH / 2, boxW, boxH, 10);
    ctx.fillStyle = settings.backgroundColor;
    ctx.fill();
    ctx.fillStyle = settings.textColor;
    ctx.textAlign = 'center';
    ctx.fillText(active.text, w / 2, cy, w * 0.84);
  } else {
    // Dynamic Captions — word-by-word highlight with scale & pill, wrapped to the frame width
    const words = active.words;
    const HILITE = 1.12;
    const spaceW = ctx.measureText(' ').width;
    const base = words.map((wd) => ctx.measureText(wd.word).width);
    const isCur = words.map((wd) => time >= wd.start && time <= wd.end);
    // the highlighted word gets a wider slot so its enlarged glyphs never collide with neighbours
    const slot = base.map((bw, i) => (isCur[i] ? bw * HILITE : bw));
    const maxLineW = w * 0.84;

    const lines: number[][] = [[]];
    let lineW = 0;
    for (let i = 0; i < words.length; i++) {
      const add = slot[i] + (lines[lines.length - 1].length ? spaceW : 0);
      if (lineW + add > maxLineW && lines[lines.length - 1].length > 0) {
        lines.push([]);
        lineW = 0;
      }
      lineW += slot[i] + (lines[lines.length - 1].length > 0 ? spaceW : 0);
      lines[lines.length - 1].push(i);
    }
    const widthOf = (idxs: number[]) => idxs.reduce((a, i) => a + slot[i], 0) + spaceW * Math.max(0, idxs.length - 1);
    const widest = Math.max(...lines.map(widthOf));
    const lineH = settings.fontSize * 1.25;
    const padX = 28;
    const padY = 16;
    const boxW = Math.min(w * 0.94, widest + padX * 2);
    const boxH = lines.length * lineH + padY * 2;
    const top = Math.min(h - boxH - 8, cy - boxH / 2);

    drawRoundedRectPath(ctx, (w - boxW) / 2, top, boxW, boxH, 16);
    ctx.fillStyle = settings.backgroundColor;
    ctx.fill();

    ctx.textAlign = 'left';
    lines.forEach((idxs, li) => {
      const y = top + padY + lineH * li + lineH / 2;
      let x = (w - widthOf(idxs)) / 2;
      for (const i of idxs) {
        const wd = words[i];
        ctx.save();
        if (isCur[i]) {
          ctx.translate(x + slot[i] / 2, y);
          ctx.scale(HILITE, HILITE);
          ctx.shadowColor = settings.highlightColor;
          ctx.shadowBlur = 12;
          ctx.fillStyle = settings.highlightColor;
          ctx.fillText(wd.word, -base[i] / 2, 0);
        } else {
          ctx.fillStyle = time > wd.end ? settings.textColor : 'rgba(255,255,255,0.72)';
          ctx.fillText(wd.word, x, y);
        }
        ctx.restore();
        x += slot[i] + spaceW;
      }
    });
  }

  ctx.restore();
}

let sharedScratchCanvas: HTMLCanvasElement | null = null;
function getScratchCanvas(w: number, h: number): HTMLCanvasElement {
  if (!sharedScratchCanvas) {
    sharedScratchCanvas = document.createElement('canvas');
  }
  if (sharedScratchCanvas.width !== w) sharedScratchCanvas.width = w;
  if (sharedScratchCanvas.height !== h) sharedScratchCanvas.height = h;
  return sharedScratchCanvas;
}

export interface ClipGeometry {
  clip: Clip;
  cx: number;
  cy: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
}

/**
 * Compute the stage-space center, unscaled box dimensions, scale, and rotation of a clip at `time`.
 * Used both for hit-testing clicks on the canvas and for drawing interactive resize/rotate handles.
 */
export function getClipGeometry(
  project: StudioProject,
  clip: Clip,
  time: number,
  assetById: Map<string, SourceAsset>,
  mediaMap?: MediaSourceElementMap
): ClipGeometry | null {
  if (clip.kind === 'audio' || clip.kind === 'group') return null;
  if (time < clip.start || time > clip.start + clip.duration) return null;
  const localTime = Math.max(0, time - clip.start);
  const tx = evaluateParam(clip.transform.x, localTime);
  const ty = evaluateParam(clip.transform.y, localTime);
  const sx = evaluateParam(clip.transform.scaleX, localTime);
  const sy = evaluateParam(clip.transform.scaleY, localTime);
  const rot = evaluateParam(clip.transform.rotation, localTime);
  const bDelta = evaluateBehaviors(clip.behaviors, localTime, clip.duration);

  let width = project.width;
  let height = project.height;

  if (clip.kind === 'callout' && clip.callout) {
    width = Math.max(40, clip.callout.width);
    height = Math.max(30, clip.callout.height);
  } else if (clip.kind === 'placeholder') {
    width = 640;
    height = 360;
  } else if (clip.kind !== 'shader') {
    const asset = clip.sourceId ? assetById.get(clip.sourceId) : undefined;
    let natW = asset?.width || project.width;
    let natH = asset?.height || project.height;
    if (asset && mediaMap) {
      if (asset.kind === 'image') {
        const img = mediaMap.images.get(asset.id);
        if (img && img.naturalWidth > 0) {
          natW = img.naturalWidth;
          natH = img.naturalHeight;
        }
      } else {
        const vid = mediaMap.videos.get(asset.id);
        if (vid && vid.videoWidth > 0) {
          natW = vid.videoWidth;
          natH = vid.videoHeight;
        }
      }
    }
    const fitScale = Math.min(project.width / Math.max(1, natW), project.height / Math.max(1, natH));
    width = natW * fitScale;
    height = natH * fitScale;
  }

  return {
    clip,
    cx: project.width / 2 + tx + bDelta.dx,
    cy: project.height / 2 + ty + bDelta.dy,
    width,
    height,
    scaleX: sx * bDelta.scaleX,
    scaleY: sy * bDelta.scaleY,
    rotationDeg: rot + bDelta.rotationDeg,
  };
}

/** Hit-test stage coordinates (px in project width/height space) against top-most visible unlocked clip. */
export function hitTestCanvasClips(
  project: StudioProject,
  time: number,
  stageX: number,
  stageY: number,
  mediaMap?: MediaSourceElementMap
): Clip | null {
  const assetById = new Map<string, SourceAsset>();
  for (const a of project.assets) assetById.set(a.id, a);
  const topDownTracks = [...project.tracks].sort((a, b) => b.index - a.index);

  for (const track of topDownTracks) {
    if (track.hidden || track.locked) continue;
    const laneClips = project.clips
      .filter((c) => c.trackId === track.id && !c.locked && c.kind !== 'audio' && time >= c.start && time <= c.start + c.duration)
      .reverse();

    for (const clip of laneClips) {
      const geo = getClipGeometry(project, clip, time, assetById, mediaMap);
      if (!geo) continue;
      const rad = (-geo.rotationDeg * Math.PI) / 180;
      const dx = stageX - geo.cx;
      const dy = stageY - geo.cy;
      const lx = (dx * Math.cos(rad) - dy * Math.sin(rad)) / Math.max(0.05, Math.abs(geo.scaleX));
      const ly = (dx * Math.sin(rad) + dy * Math.cos(rad)) / Math.max(0.05, Math.abs(geo.scaleY));
      if (Math.abs(lx) <= geo.width / 2 + 12 && Math.abs(ly) <= geo.height / 2 + 12) {
        return clip;
      }
    }
  }
  return null;
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  project: StudioProject,
  time: number,
  mediaMap: MediaSourceElementMap,
  options?: {
    burnCaptions?: boolean;
    selectedClipId?: string | null;
    showGuides?: boolean;
    showSafeZones?: boolean;
    snapGuides?: { x?: boolean; y?: boolean };
  }
): void {
  const { width, height } = project;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = project.backgroundColor || '#050a14';
  ctx.fillRect(0, 0, width, height);

  const assetById = new Map<string, SourceAsset>();
  for (const a of project.assets) assetById.set(a.id, a);

  const sortedTracks = [...project.tracks].sort((a, b) => a.index - b.index);

  for (const track of sortedTracks) {
    if (track.hidden) continue;
    const trackClips = project.clips.filter(
      (c) => c.trackId === track.id && time >= c.start && time <= c.start + c.duration
    );

    for (const clip of trackClips) {
      if (clip.kind === 'audio') continue;
      renderSingleClip(ctx, project, clip, time, assetById, mediaMap);
    }
  }

  if (options?.burnCaptions !== false) {
    renderCaptionsOverlay(ctx, project.captions, project.captionSettings, time, width, height);
  }

  // Optional center alignment guides & social safe zones
  if (options?.showGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = Math.max(1.5, width / 960);
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, height);
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    // Rule-of-thirds lines
    ctx.moveTo(width / 3, 0);
    ctx.lineTo(width / 3, height);
    ctx.moveTo((width * 2) / 3, 0);
    ctx.lineTo((width * 2) / 3, height);
    ctx.moveTo(0, height / 3);
    ctx.lineTo(width, height / 3);
    ctx.moveTo(0, (height * 2) / 3);
    ctx.lineTo(width, (height * 2) / 3);
    ctx.stroke();
    ctx.restore();
  }

  if (options?.showSafeZones) {
    ctx.save();
    const padX = width * 0.08;
    const padTop = height * 0.1;
    const padBottom = height > width ? height * 0.2 : height * 0.12;
    ctx.strokeStyle = 'rgba(245, 192, 74, 0.55)';
    ctx.setLineDash([10, 6]);
    ctx.lineWidth = Math.max(2, width / 640);
    ctx.strokeRect(padX, padTop, width - padX * 2, height - padTop - padBottom);
    ctx.fillStyle = 'rgba(245, 192, 74, 0.75)';
    ctx.font = `600 ${Math.max(16, Math.round(width * 0.014))}px Inter, sans-serif`;
    ctx.fillText('SAFE ZONE', padX + 12, padTop + 26);
    ctx.restore();
  }

  // Live snap-to-center indicator while dragging
  if (options?.snapGuides?.x || options?.snapGuides?.y) {
    ctx.save();
    ctx.strokeStyle = '#f5c04a';
    ctx.lineWidth = Math.max(2, width / 640);
    ctx.beginPath();
    if (options.snapGuides.x) {
      ctx.moveTo(width / 2, 0);
      ctx.lineTo(width / 2, height);
    }
    if (options.snapGuides.y) {
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Selection bounding box + corner resize handles + top rotation handle (preview only)
  if (options?.selectedClipId) {
    const sel = project.clips.find((c) => c.id === options.selectedClipId);
    const selTrack = sel ? project.tracks.find((t) => t.id === sel.trackId) : null;
    if (sel && selTrack && !selTrack.hidden) {
      const geo = getClipGeometry(project, sel, time, assetById, mediaMap);
      if (geo) {
        const bw = geo.width * Math.abs(geo.scaleX);
        const bh = geo.height * Math.abs(geo.scaleY);
        const handleSize = Math.max(12, Math.min(22, Math.round(Math.max(width, height) * 0.011)));
        const rotDist = Math.max(28, Math.round(Math.max(width, height) * 0.028));
        ctx.save();
        ctx.translate(geo.cx, geo.cy);
        ctx.rotate((geo.rotationDeg * Math.PI) / 180);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(2, Math.round(Math.max(width, height) / 540));
        ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);

        // Rotation stem & knob
        ctx.beginPath();
        ctx.moveTo(0, -bh / 2);
        ctx.lineTo(0, -bh / 2 - rotDist);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -bh / 2 - rotDist, handleSize * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = '#f5c04a';
        ctx.fill();
        ctx.strokeStyle = '#050a14';
        ctx.lineWidth = 2;
        ctx.stroke();

        // 4 corner resize handles
        const corners = [
          [-bw / 2, -bh / 2],
          [bw / 2, -bh / 2],
          [bw / 2, bh / 2],
          [-bw / 2, bh / 2],
        ];
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2.5;
        for (const [cx, cy] of corners) {
          ctx.fillRect(cx - handleSize / 2, cy - handleSize / 2, handleSize, handleSize);
          ctx.strokeRect(cx - handleSize / 2, cy - handleSize / 2, handleSize, handleSize);
        }
        ctx.restore();
      }
    }
  }

  ctx.restore();
}

function renderSingleClip(
  ctx: CanvasRenderingContext2D,
  project: StudioProject,
  clip: Clip,
  time: number,
  assetById: Map<string, SourceAsset>,
  mediaMap: MediaSourceElementMap
): void {
  const localTime = Math.max(0, time - clip.start);

  // Nested group recursion
  if (clip.kind === 'group' && clip.children) {
    for (const child of clip.children) {
      if (localTime >= child.start && localTime <= child.start + child.duration) {
        renderSingleClip(ctx, project, child, localTime, assetById, mediaMap);
      }
    }
    return;
  }

  const tx = evaluateParam(clip.transform.x, localTime);
  const ty = evaluateParam(clip.transform.y, localTime);
  const sx = evaluateParam(clip.transform.scaleX, localTime);
  const sy = evaluateParam(clip.transform.scaleY, localTime);
  const rot = evaluateParam(clip.transform.rotation, localTime);
  let opacity = evaluateParam(clip.transform.opacity, localTime);

  const bDelta = evaluateBehaviors(clip.behaviors, localTime, clip.duration);
  let finalX = project.width / 2 + tx + bDelta.dx;
  let finalY = project.height / 2 + ty + bDelta.dy;
  let finalSx = sx * bDelta.scaleX;
  let finalSy = sy * bDelta.scaleY;
  const finalRot = rot + bDelta.rotationDeg;
  opacity *= bDelta.opacity;

  // Transitions (In / Out)
  let wipeProgress = 1;
  let wipeKind: string | null = null;
  let transitionBlur = 0;

  if (clip.transitionIn && localTime < clip.transitionIn.duration) {
    const p = Math.max(0, Math.min(1, localTime / Math.max(0.05, clip.transitionIn.duration)));
    switch (clip.transitionIn.kind) {
      case 'crossfade':
      case 'dipBlack':
      case 'dipWhite':
        opacity *= p;
        break;
      case 'slideLeft':
        finalX += (1 - p) * project.width;
        break;
      case 'slideRight':
        finalX -= (1 - p) * project.width;
        break;
      case 'zoomIn':
        finalSx *= 0.25 + 0.75 * p;
        finalSy *= 0.25 + 0.75 * p;
        opacity *= p;
        break;
      case 'blur':
        transitionBlur = (1 - p) * 24;
        opacity *= p;
        break;
      default:
        wipeProgress = p;
        wipeKind = clip.transitionIn.kind;
        break;
    }
  }

  if (clip.transitionOut && localTime > clip.duration - clip.transitionOut.duration) {
    const p = Math.max(
      0,
      Math.min(1, (clip.duration - localTime) / Math.max(0.05, clip.transitionOut.duration))
    );
    switch (clip.transitionOut.kind) {
      case 'crossfade':
      case 'dipBlack':
      case 'dipWhite':
        opacity *= p;
        break;
      case 'slideLeft':
        finalX -= (1 - p) * project.width;
        break;
      case 'slideRight':
        finalX += (1 - p) * project.width;
        break;
      case 'zoomIn':
        finalSx *= 0.25 + 0.75 * p;
        finalSy *= 0.25 + 0.75 * p;
        opacity *= p;
        break;
      case 'blur':
        transitionBlur = Math.max(transitionBlur, (1 - p) * 24);
        opacity *= p;
        break;
      default:
        wipeProgress = Math.min(wipeProgress, p);
        wipeKind = clip.transitionOut.kind;
        break;
    }
  }

  if (opacity <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));

  const blendFx = clip.effects.find((e) => e.type === 'blendMode' && e.enabled);
  const activeBlend = (blendFx?.params.mode as BlendMode) || clip.blendMode || 'normal';
  ctx.globalCompositeOperation = mapBlendMode(activeBlend);

  ctx.translate(finalX, finalY);
  ctx.rotate((finalRot * Math.PI) / 180);
  ctx.scale(finalSx * (clip.transform.flipX ? -1 : 1), finalSy * (clip.transform.flipY ? -1 : 1));

  // Build CSS filter chain from visual effects
  const filters: string[] = [];
  const colorAdj = clip.effects.find((e) => e.type === 'colorAdjustment' && e.enabled);
  if (colorAdj) {
    const br = 1 + Number(colorAdj.params.brightness ?? 0);
    const co = 1 + Number(colorAdj.params.contrast ?? 0);
    const sa = 1 + Number(colorAdj.params.saturation ?? 0);
    filters.push(`brightness(${br}) contrast(${co}) saturate(${sa})`);
  }
  const sepiaFx = clip.effects.find((e) => e.type === 'sepia' && e.enabled);
  if (sepiaFx) filters.push(`sepia(${Number(sepiaFx.params.amount ?? 0.85)})`);
  const blurFx = clip.effects.find((e) => e.type === 'blurRegion' && e.enabled);
  if (blurFx) filters.push(`blur(${Number(blurFx.params.sigma ?? 12)}px)`);
  if (transitionBlur > 0.2) filters.push(`blur(${transitionBlur.toFixed(1)}px)`);
  if (filters.length > 0) ctx.filter = filters.join(' ');

  // Drop Shadow / Glow
  const shadowFx = clip.effects.find((e) => e.type === 'dropShadow' && e.enabled);
  if (shadowFx) {
    const angleRad = (Number(shadowFx.params.angle ?? 135) * Math.PI) / 180;
    const offset = Number(shadowFx.params.offset ?? 12);
    ctx.shadowColor = String(shadowFx.params.color ?? 'rgba(0,0,0,0.65)');
    ctx.shadowBlur = Number(shadowFx.params.blur ?? 16);
    ctx.shadowOffsetX = Math.cos(angleRad) * offset;
    ctx.shadowOffsetY = Math.sin(angleRad) * offset;
  }
  const glowFx = clip.effects.find((e) => e.type === 'glow' && e.enabled);
  if (glowFx) {
    ctx.shadowColor = String(glowFx.params.color ?? '#38bdf8');
    ctx.shadowBlur = Number(glowFx.params.radius ?? 24) * Number(glowFx.params.intensity ?? 1);
  }

  // Render by clip kind
  if (clip.kind === 'shader' && clip.shader) {
    // Origin is translated to canvas center; shift back to top-left so shader fills the entire frame.
    ctx.translate(-project.width / 2, -project.height / 2);
    renderProceduralShader(ctx, clip.shader, project.width, project.height, time);
    ctx.restore();
    return;
  }

  if (clip.kind === 'callout' && clip.callout) {
    renderCallout(ctx, clip.callout, localTime, ctx.canvas);
    ctx.restore();
    return;
  }

  if (clip.kind === 'placeholder') {
    const w = 640;
    const h = 360;
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 16);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 28px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clip.name || 'Placeholder', 0, 0);
    ctx.restore();
    return;
  }

  // Video / Screen / Image media
  const asset = clip.sourceId ? assetById.get(clip.sourceId) : undefined;
  let drawSource: HTMLVideoElement | HTMLImageElement | null = null;
  let natW = asset?.width || project.width;
  let natH = asset?.height || project.height;

  if (asset) {
    if (asset.kind === 'image') {
      const img = mediaMap.images.get(asset.id);
      if (img && img.complete && img.naturalWidth > 0) {
        drawSource = img;
        natW = img.naturalWidth;
        natH = img.naturalHeight;
      }
    } else {
      const vid = mediaMap.videos.get(asset.id);
      if (vid && vid.readyState >= 2) {
        drawSource = vid;
        natW = vid.videoWidth || natW;
        natH = vid.videoHeight || natH;
      }
    }
  }

  // Fit media into canvas aspect ratio by default
  const fitScale = Math.min(project.width / Math.max(1, natW), project.height / Math.max(1, natH));
  const drawW = natW * fitScale;
  const drawH = natH * fitScale;
  const left = -drawW / 2;
  const top = -drawH / 2;

  // Crop & Wipe Clipping
  const cL = clip.transform.cropLeft * drawW;
  const cR = clip.transform.cropRight * drawW;
  const cT = clip.transform.cropTop * drawH;
  const cB = clip.transform.cropBottom * drawH;
  const visX = left + cL;
  const visY = top + cT;
  const visW = Math.max(1, drawW - cL - cR);
  const visH = Math.max(1, drawH - cT - cB);

  const cornerFx = clip.effects.find((e) => e.type === 'cornerRounding' && e.enabled);
  const radius = cornerFx ? Number(cornerFx.params.radius ?? 20) : 0;

  ctx.save();
  if (wipeKind) {
    ctx.beginPath();
    if (wipeKind === 'wipeLeft') ctx.rect(visX, visY, visW * wipeProgress, visH);
    else if (wipeKind === 'wipeRight') ctx.rect(visX + visW * (1 - wipeProgress), visY, visW * wipeProgress, visH);
    else if (wipeKind === 'wipeUp') ctx.rect(visX, visY, visW, visH * wipeProgress);
    else if (wipeKind === 'wipeDown') ctx.rect(visX, visY + visH * (1 - wipeProgress), visW, visH * wipeProgress);
    else if (wipeKind === 'radialWipe') ctx.arc(0, 0, Math.hypot(visW, visH) * 0.6 * wipeProgress, 0, Math.PI * 2);
    else if (wipeKind === 'splitHorizontal') {
      const hh = (visH * wipeProgress) / 2;
      ctx.rect(visX, -hh, visW, hh * 2);
    }
    ctx.clip();
  }

  if (radius > 0 || cL > 0 || cR > 0 || cT > 0 || cB > 0) {
    drawRoundedRectPath(ctx, visX, visY, visW, visH, radius);
    ctx.clip();
  }

  if (drawSource) {
    const needsPixelFx = clip.effects.some(
      (e) =>
        e.enabled &&
        (e.type === 'chromaKey' || e.type === 'backgroundRemoval' || e.type === 'colorLut' || e.type === 'colorize')
    );
    if (needsPixelFx) {
      const sw = Math.max(1, Math.min(960, Math.round(drawW)));
      const sh = Math.max(1, Math.min(540, Math.round(drawH)));
      const scratch = getScratchCanvas(sw, sh);
      const sctx = scratch.getContext('2d', { willReadFrequently: true });
      if (sctx) {
        sctx.clearRect(0, 0, sw, sh);
        sctx.drawImage(drawSource, 0, 0, sw, sh);
        applyPixelEffects(sctx, sw, sh, clip, project.luts);
        ctx.drawImage(scratch, left, top, drawW, drawH);
      }
    } else {
      ctx.drawImage(drawSource, left, top, drawW, drawH);
    }
  } else {
    // Fallback preview card if media not yet decoded
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(left, top, drawW, drawH);
    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 24px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clip.name, 0, 0);
  }

  // Vignette overlay
  const vigFx = clip.effects.find((e) => e.type === 'vignette' && e.enabled);
  if (vigFx) {
    const intensity = Number(vigFx.params.intensity ?? 0.65);
    const vg = ctx.createRadialGradient(0, 0, Math.min(visW, visH) * 0.25, 0, 0, Math.max(visW, visH) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${intensity})`);
    ctx.fillStyle = vg;
    ctx.fillRect(visX, visY, visW, visH);
  }

  // Non-destructive cursor overlay for screen recordings
  if (asset?.cursorSidecar) {
    const mediaTime = clip.mediaStart + localTime * clip.speed;
    const cursorState = evaluateCursorAtTime(asset.cursorSidecar, mediaTime, clip);
    renderCursorOverlay(ctx, cursorState, left, top, drawW, drawH, clip);
  }

  ctx.restore(); // end clip path

  // Border effect
  const borderFx = clip.effects.find((e) => e.type === 'border' && e.enabled);
  if (borderFx) {
    ctx.strokeStyle = String(borderFx.params.color ?? '#ffffff');
    ctx.lineWidth = Number(borderFx.params.width ?? 6);
    drawRoundedRectPath(ctx, visX, visY, visW, visH, radius);
    ctx.stroke();
  }

  // Device frame effect
  const frameFx = clip.effects.find((e) => e.type === 'deviceFrame' && e.enabled);
  if (frameFx) {
    renderDeviceFrame(ctx, (frameFx.params.frame as DeviceFrameKind) || 'laptop', visX, visY, visW, visH);
  }

  ctx.restore();
}
