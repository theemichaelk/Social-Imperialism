'use strict';

/**
 * Genre-specific FFmpeg card chrome for the Motion Explainer fallback renderer.
 * Every shape stays inside the card's open middle band, so the face-safe layering
 * that already protects the card protects these too.
 */

function box(x, y, w, h, color, alpha = 1, t = 'fill', enable = '') {
  const r = (n) => Math.max(0, Math.round(n));
  return 'drawbox=x=' + r(x) + ':y=' + r(y) + ':w=' + Math.max(2, r(w)) + ':h=' + Math.max(2, r(h)) +
    ':color=' + color + '@' + alpha + ':t=' + t + (enable ? ":enable='" + enable + "'" : '');
}

function on(a, b) {
  return 'between(t\\,' + a.toFixed(2) + '\\,' + b.toFixed(2) + ')';
}

function cardChrome(layout, { x, y, w, h, primary, accent, surface }) {
  switch (layout) {
    case 'glass':
      return { alpha: '0.46', border: [box(x, y, w, h, '0xffffff', 0.28, 3), box(x + 18, y + 18, w - 36, 2, '0xffffff', 0.18)] };
    case 'bento':
      return { alpha: '0.82', border: [box(x, y + h - 8, w * 0.62, 8, primary), box(x + w * 0.64, y + h - 8, w * 0.36, 8, accent)] };
    case 'split':
      return { alpha: '0.8', border: [box(x + w / 2, y, w / 2, h, accent, 0.12), box(x + w / 2, y, w / 2, 6, accent)] };
    case 'stomp':
      return { alpha: '0.92', border: [box(x, y, w, h, primary, 1, 10)] };
    case 'editorial':
      return { alpha: '0.9', border: [box(x + 14, y + 14, w - 28, h - 28, accent, 0.45, 2), box(x + 22, y + 22, w - 44, h - 44, accent, 0.2, 1)] };
    case 'quote':
      return { alpha: '0.7', border: [box(x, y, 14, h, accent)] };
    case 'receipt':
      return { alpha: '0.94', border: Array.from({ length: 12 }, (_, i) => box(x + (w / 12) * i, y + h, w / 24, 10, surface, 0.94)) };
    case 'thread':
      return { alpha: '0.6', border: [box(x + 20, y + 20, 4, h - 40, accent, 0.6)] };
    case 'map':
      return { alpha: '0.84', border: [box(x, y, w, h, accent, 0.5, 2)] };
    case 'recap':
      return { alpha: '0.88', border: [box(x, y, w * 0.5, 10, primary), box(x + w * 0.5, y, w * 0.5, 10, accent)] };
    case 'quiz':
      return { alpha: '0.86', border: [box(x, y, w, h, accent, 0.8, 5)] };
    case 'flow':
      return { alpha: '0.72', border: [box(x, y + h - 4, w, 4, accent, 0.8)] };
    default:
      return { alpha: '0.8', border: [box(x, y, w, h, primary, 0.4, 2)] };
  }
}

function sceneArt(layout, { x, y, w, h, primary, accent, start, end, idx, count }) {
  const out = [];
  const span = Math.max(0.4, end - start);
  const at = (k, n) => on(start + (span * 0.55 * k) / n, end);
  const all = on(start, end);
  if (h < 60 || w < 120) return out;
  switch (layout) {
    case 'chart': {
      const n = 6;
      const bw = w / n;
      for (let i = 0; i < n; i++) {
        const frac = 0.25 + 0.75 * ((i + 1) / n) * (0.7 + 0.3 * ((i + idx) % 2));
        const bh = h * Math.min(1, frac);
        out.push(box(x + i * bw + bw * 0.15, y + h - bh, bw * 0.7, bh, i === n - 1 ? accent : primary, 0.85, 'fill', at(i, n)));
      }
      out.push(box(x, y + h, w, 3, '0xffffff', 0.4, 'fill', all));
      break;
    }
    case 'bento': {
      const g = 14;
      out.push(box(x, y, w * 0.58, h, primary, 0.35, 'fill', at(0, 3)));
      out.push(box(x + w * 0.58 + g, y, w * 0.42 - g, h / 2 - g / 2, accent, 0.4, 'fill', at(1, 3)));
      out.push(box(x + w * 0.58 + g, y + h / 2 + g / 2, w * 0.42 - g, h / 2 - g / 2, '0xffffff', 0.16, 'fill', at(2, 3)));
      break;
    }
    case 'split': {
      out.push(box(x, y + h * 0.2, w * 0.42, h * 0.6, '0xffffff', 0.14, 'fill', at(0, 2)));
      out.push(box(x + w * 0.58, y, w * 0.42, h, accent, 0.55, 'fill', at(1, 2)));
      break;
    }
    case 'stomp': {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const a = start + (span * i) / n;
        out.push(box(x, y + (h / n) * i, w * (1 - i * 0.18), h / n - 8, i % 2 ? accent : primary, 0.9, 'fill', on(a, end)));
      }
      break;
    }
    case 'thread': {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const rh = h / n;
        const yy = y + i * rh;
        out.push(box(x, yy + 6, rh - 16, rh - 16, i % 2 ? accent : primary, 0.9, 'fill', at(i, n)));
        out.push(box(x + rh, yy + 6, w - rh - (i % 2) * 60, rh - 16, '0xffffff', 0.12, 'fill', at(i, n)));
        out.push(box(x + rh + 14, yy + rh * 0.35, (w - rh) * 0.5, 6, '0xffffff', 0.35, 'fill', at(i, n)));
      }
      break;
    }
    case 'quiz': {
      const g = 12;
      const cw = (w - g) / 2;
      const chh = (h - g) / 2;
      const pick = (idx * 3 + 1) % 4;
      for (let i = 0; i < 4; i++) {
        const cx = x + (i % 2) * (cw + g);
        const cy = y + Math.floor(i / 2) * (chh + g);
        out.push(box(cx, cy, cw, chh, '0xffffff', 0.14, 'fill', at(i, 4)));
        if (i === pick) out.push(box(cx, cy, cw, chh, accent, 0.75, 'fill', on(start + span * 0.7, end)));
      }
      break;
    }
    case 'quote': {
      out.push(box(x, y, 40, 40, accent, 1, 'fill', all));
      out.push(box(x + 52, y, 40, 40, accent, 1, 'fill', all));
      for (let i = 0; i < 3; i++) out.push(box(x, y + 60 + i * ((h - 60) / 3), w * (0.95 - i * 0.2), Math.max(8, (h - 60) / 3 - 14), primary, 0.35, 'fill', at(i, 3)));
      break;
    }
    case 'editorial': {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const px = x + (w / n) * i + 10;
        const py = y + (i % 2) * h * 0.25;
        out.push(box(px, py, w / n - 20, h * 0.7, '0xffffff', 0.14, 'fill', at(i, n)));
        out.push(box(px + (w / n - 20) / 2 - 7, py - 4, 14, 14, accent, 1, 'fill', at(i, n)));
        if (i < n - 1) out.push(box(px + (w / n - 20) / 2, py + 2, w / n, 3, accent, 0.7, 'fill', at(i + 1, n)));
      }
      break;
    }
    case 'flow': {
      const n = 4;
      const nw = w / (n * 1.5);
      for (let i = 0; i < n; i++) {
        const nx = x + i * ((w - nw) / (n - 1));
        const ny = y + (i % 2 ? h * 0.45 : 0);
        out.push(box(nx, ny, nw, h * 0.55, i === n - 1 ? accent : primary, 0.75, 'fill', at(i, n)));
        if (i < n - 1) out.push(box(nx + nw, y + h / 2, (w - nw) / (n - 1) - nw, 4, '0xffffff', 0.5, 'fill', at(i + 1, n)));
      }
      break;
    }
    case 'map': {
      for (let i = 1; i < 6; i++) out.push(box(x + (w / 6) * i, y, 2, h, '0xffffff', 0.12, 'fill', all));
      for (let i = 1; i < 3; i++) out.push(box(x, y + (h / 3) * i, w, 2, '0xffffff', 0.12, 'fill', all));
      const px = x + w * (0.2 + ((idx * 0.37) % 0.6));
      const py = y + h * 0.5;
      out.push(box(x + 10, py, px - x - 10, 4, primary, 0.8, 'fill', at(0, 2)));
      out.push(box(px - 22, py - 22, 44, 44, accent, 0.8, 4, at(1, 2)));
      out.push(box(px - 8, py - 8, 16, 16, accent, 1, 'fill', at(1, 2)));
      break;
    }
    case 'receipt': {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const yy = y + (h / n) * i;
        out.push(box(x, yy, w * (0.4 + ((i + idx) % 3) * 0.1), 8, '0xffffff', 0.35, 'fill', at(i, n)));
        out.push(box(x + w * 0.82, yy, w * 0.18, 8, i === n - 1 ? accent : primary, 0.9, 'fill', at(i, n)));
      }
      break;
    }
    case 'recap': {
      const n = Math.max(2, count);
      const sw = w / n;
      for (let i = 0; i < n; i++) out.push(box(x + i * sw + 4, y, sw - 8, 12, i <= idx ? accent : '0xffffff', i <= idx ? 1 : 0.2, 'fill', all));
      out.push(box(x, y + 30, w * ((idx + 1) / n), h - 30, primary, 0.5, 'fill', at(1, 2)));
      break;
    }
    case 'glass':
    default: {
      out.push(box(x, y, w * 0.7, h * 0.62, '0xffffff', 0.1, 'fill', at(0, 2)));
      out.push(box(x, y, w * 0.7, h * 0.62, '0xffffff', 0.3, 2, at(0, 2)));
      out.push(box(x + w * 0.3, y + h * 0.38, w * 0.7, h * 0.62, primary, 0.28, 'fill', at(1, 2)));
      out.push(box(x + w * 0.3, y + h * 0.38, w * 0.7, h * 0.62, accent, 0.6, 2, at(1, 2)));
    }
  }
  return out;
}

module.exports = { cardChrome, sceneArt };
