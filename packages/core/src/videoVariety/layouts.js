'use strict';

/**
 * Structural geometry for each layout template. The picture framing and the overlay
 * placement both read from here, so they always line up.
 */

const R = Math.round;
const ev = (n) => Math.max(0, Math.floor(n / 2) * 2);
const rect = (x, y, w, h) => ({ x: ev(x), y: ev(y), w: Math.max(2, ev(w)), h: Math.max(2, ev(h)) });

function safe(width, height) {
  if (height > width * 1.2) return { x: R(width * 0.111), y: R(height * 0.15), w: R(width * 0.708), h: R(height * 0.5) };
  const m = R(Math.min(width, height) * 0.07);
  return { x: m, y: m, w: width - m * 2, h: height - m * 2 };
}

/**
 * picture: where the footage sits. title/caption: boxes for text. pop: area for pop-outs.
 */
function geometry(layout, width, height) {
  const W = width; const H = height;
  const z = safe(W, H);
  const P = H > W * 1.2;
  const u = Math.min(W, H) / 1080;
  const full = rect(0, 0, W, H);
  const zb = z.y + z.h;
  const capH = R(150 * u);
  const kind = layout.structure || 'editorial';
  const g = { kind, portrait: P, zone: z, u, picture: full, radius: 0, backdrop: 'none', scrim: null, titleHold: 0 };

  if (P) {
    switch (kind) {
      case 'editorial': // full bleed, bottom-left editorial title
        g.scrim = 'bottom';
        g.title = { x: z.x, y: zb - R(300 * u), w: z.w, h: R(300 * u), anchor: 'bottom' };
        g.caption = { x: z.x, y: z.y + R(40 * u), w: z.w, h: capH };
        g.pop = { x: z.x, y: z.y + R(260 * u), w: z.w, h: R(300 * u) };
        g.titleHold = 4.2;
        break;
      case 'minimal': // centred big type, title only for the intro
        g.scrim = 'center';
        g.title = { x: z.x, y: z.y + R(220 * u), w: z.w, h: R(420 * u), anchor: 'middle' };
        g.caption = { x: z.x, y: R(H * 0.44), w: z.w, h: capH };
        g.pop = { x: z.x, y: z.y, w: z.w, h: R(240 * u) };
        g.titleHold = 2.2;
        break;
      case 'card': // framed picture-in-picture card
        g.backdrop = 'gradient';
        g.picture = rect(W * 0.08, H * 0.27, W * 0.84, H * 0.52);
        g.radius = R(44 * u);
        g.title = { x: z.x, y: R(H * 0.12), w: z.w, h: R(H * 0.13), anchor: 'bottom' };
        g.caption = { x: z.x, y: zb - capH - R(20 * u), w: z.w, h: capH };
        g.pop = { x: g.picture.x + R(20 * u), y: g.picture.y + R(20 * u), w: g.picture.w - R(40 * u), h: R(260 * u) };
        break;
      case 'split': // footage on top, solid text panel below
        g.backdrop = 'solid';
        g.picture = rect(0, 0, W, H * 0.40);
        g.title = { x: z.x, y: R(H * 0.425), w: z.w, h: R(H * 0.1), anchor: 'top' };
        g.caption = { x: z.x, y: R(H * 0.555), w: z.w, h: capH };
        g.pop = { x: z.x, y: R(H * 0.16), w: z.w, h: R(H * 0.2) };
        break;
      case 'news': // news ticker strip
        g.scrim = 'bottom';
        g.title = { x: R(W * 0.06), y: zb - R(210 * u), w: R(W * 0.88), h: R(210 * u), anchor: 'bottom' };
        g.caption = { x: z.x, y: zb - R(210 * u) - capH - R(60 * u), w: z.w, h: capH };
        g.pop = { x: z.x, y: z.y + R(20 * u), w: z.w, h: R(280 * u) };
        break;
      case 'kinetic': // kinetic type only
        g.scrim = 'dim';
        g.title = { x: z.x, y: z.y, w: z.w, h: R(110 * u), anchor: 'top' };
        g.caption = { x: z.x, y: R(H * 0.36), w: z.w, h: R(320 * u) };
        g.pop = { x: z.x, y: R(H * 0.54), w: z.w, h: R(200 * u) };
        g.titleHold = 3;
        break;
      case 'polaroid': // polaroid collage
        g.backdrop = 'paper';
        g.picture = rect(W * 0.14, H * 0.25, W * 0.72, H * 0.33);
        g.radius = R(8 * u);
        g.title = { x: z.x, y: R(H * 0.09), w: z.w, h: R(H * 0.11), anchor: 'bottom' };
        g.caption = { x: g.picture.x, y: g.picture.y + g.picture.h + R(28 * u), w: g.picture.w, h: R(110 * u) };
        g.pop = { x: R(W * 0.06), y: g.picture.y - R(40 * u), w: R(W * 0.88), h: R(240 * u) };
        break;
      case 'stack': // vertical stack of quote cards
        g.backdrop = 'gradient';
        g.picture = rect(W * 0.1, H * 0.1, W * 0.8, H * 0.27);
        g.radius = R(36 * u);
        g.title = { x: g.picture.x, y: g.picture.y + g.picture.h + R(24 * u), w: g.picture.w, h: R(H * 0.1), anchor: 'top' };
        g.caption = { x: g.picture.x, y: g.title.y + g.title.h + R(24 * u), w: g.picture.w, h: R(H * 0.15) };
        g.pop = { x: g.picture.x, y: g.picture.y + R(10 * u), w: g.picture.w, h: R(220 * u) };
        break;
      case 'magazine': // magazine cover masthead
        g.scrim = 'top';
        g.title = { x: R(W * 0.06), y: R(H * 0.08), w: R(W * 0.88), h: R(H * 0.2), anchor: 'top' };
        g.caption = { x: z.x, y: zb - capH - R(20 * u), w: z.w, h: capH };
        g.pop = { x: z.x, y: R(H * 0.33), w: z.w, h: R(260 * u) };
        break;
      case 'sidebar': // side bar with footage beside it
        g.backdrop = 'solid';
        g.picture = rect(W * 0.2, 0, W * 0.8, H);
        g.bar = rect(0, 0, W * 0.2, H);
        g.title = { x: g.picture.x + R(40 * u), y: z.y + R(20 * u), w: z.x + z.w - (g.picture.x + R(40 * u)), h: R(260 * u), anchor: 'top' };
        g.caption = { x: g.title.x, y: zb - capH - R(30 * u), w: g.title.w, h: capH };
        g.pop = { x: g.title.x, y: R(H * 0.34), w: g.title.w, h: R(260 * u) };
        g.titleHold = 5;
        break;
      default:
        g.title = { x: z.x, y: z.y, w: z.w, h: R(240 * u), anchor: 'top' };
        g.caption = { x: z.x, y: R(H * 0.55), w: z.w, h: capH };
        g.pop = { x: z.x, y: R(H * 0.32), w: z.w, h: R(240 * u) };
    }
    return g;
  }

  // Landscape and square.
  const half = R(z.w * 0.46);
  switch (kind) {
    case 'editorial':
      g.scrim = 'bottom';
      g.title = { x: z.x, y: zb - R(260 * u), w: half, h: R(260 * u), anchor: 'bottom' };
      g.caption = { x: z.x + z.w - half, y: zb - capH, w: half, h: capH };
      g.pop = { x: z.x + z.w - half, y: z.y, w: half, h: R(240 * u) };
      g.titleHold = 4.2;
      break;
    case 'minimal':
      g.scrim = 'center';
      g.title = { x: z.x + z.w * 0.1, y: z.y + z.h * 0.2, w: z.w * 0.8, h: z.h * 0.5, anchor: 'middle' };
      g.caption = { x: z.x + z.w * 0.1, y: R(H * 0.46), w: z.w * 0.8, h: capH };
      g.pop = { x: z.x, y: z.y, w: z.w, h: R(200 * u) };
      g.titleHold = 2.2;
      break;
    case 'card':
      g.backdrop = 'gradient';
      g.picture = rect(W * 0.36, H * 0.12, W * 0.58, H * 0.76);
      g.radius = R(36 * u);
      g.title = { x: z.x, y: R(H * 0.18), w: g.picture.x - z.x - R(40 * u), h: R(H * 0.34), anchor: 'top' };
      g.caption = { x: z.x, y: R(H * 0.62), w: g.title.w, h: capH };
      g.pop = { x: g.picture.x + R(20 * u), y: g.picture.y + R(20 * u), w: g.picture.w - R(40 * u), h: R(220 * u) };
      break;
    case 'split':
      g.backdrop = 'solid';
      g.picture = rect(W * 0.42, 0, W * 0.58, H);
      g.title = { x: z.x, y: R(H * 0.16), w: g.picture.x - z.x - R(50 * u), h: R(H * 0.36), anchor: 'top' };
      g.caption = { x: z.x, y: R(H * 0.62), w: g.title.w, h: capH };
      g.pop = { x: g.picture.x + R(40 * u), y: z.y, w: g.picture.w - R(80 * u), h: R(220 * u) };
      break;
    case 'news':
      g.scrim = 'bottom';
      g.title = { x: R(W * 0.05), y: zb - R(170 * u), w: R(W * 0.9), h: R(170 * u), anchor: 'bottom' };
      g.caption = { x: z.x + z.w * 0.15, y: g.title.y - capH - R(40 * u), w: z.w * 0.7, h: capH };
      g.pop = { x: z.x, y: z.y, w: z.w, h: R(220 * u) };
      break;
    case 'kinetic':
      g.scrim = 'dim';
      g.title = { x: z.x, y: z.y, w: z.w, h: R(100 * u), anchor: 'top' };
      g.caption = { x: z.x, y: R(H * 0.36), w: z.w, h: R(300 * u) };
      g.pop = { x: z.x, y: zb - R(200 * u), w: z.w, h: R(200 * u) };
      g.titleHold = 3;
      break;
    case 'polaroid':
      g.backdrop = 'paper';
      g.picture = rect(W * 0.08, H * 0.12, W * 0.46, H * 0.62);
      g.radius = R(8 * u);
      g.title = { x: R(W * 0.6), y: R(H * 0.22), w: z.x + z.w - R(W * 0.6), h: R(H * 0.4), anchor: 'top' };
      g.caption = { x: g.picture.x, y: g.picture.y + g.picture.h + R(24 * u), w: g.picture.w, h: R(100 * u) };
      g.pop = { x: g.title.x, y: R(H * 0.66), w: g.title.w, h: R(200 * u) };
      break;
    case 'stack':
      g.backdrop = 'gradient';
      g.picture = rect(W * 0.06, H * 0.12, W * 0.48, H * 0.76);
      g.radius = R(32 * u);
      g.title = { x: R(W * 0.57), y: g.picture.y, w: R(W * 0.37), h: R(H * 0.3), anchor: 'top' };
      g.caption = { x: g.title.x, y: g.title.y + g.title.h + R(24 * u), w: g.title.w, h: R(H * 0.42) };
      g.pop = { x: g.picture.x + R(16 * u), y: g.picture.y + R(16 * u), w: g.picture.w - R(32 * u), h: R(200 * u) };
      break;
    case 'magazine':
      g.scrim = 'top';
      g.title = { x: R(W * 0.05), y: R(H * 0.06), w: R(W * 0.9), h: R(H * 0.28), anchor: 'top' };
      g.caption = { x: z.x + z.w - half, y: zb - capH, w: half, h: capH };
      g.pop = { x: z.x, y: R(H * 0.45), w: half, h: R(240 * u) };
      break;
    case 'sidebar':
      g.backdrop = 'solid';
      g.picture = rect(W * 0.1, 0, W * 0.9, H);
      g.bar = rect(0, 0, W * 0.1, H);
      g.title = { x: g.picture.x + R(50 * u), y: z.y, w: half, h: R(240 * u), anchor: 'top' };
      g.caption = { x: g.title.x, y: zb - capH, w: z.x + z.w - g.title.x, h: capH };
      g.pop = { x: z.x + z.w - half * 0.7, y: z.y, w: half * 0.7, h: R(220 * u) };
      g.titleHold = 5;
      break;
    default:
      g.title = { x: z.x, y: z.y, w: half, h: R(220 * u), anchor: 'top' };
      g.caption = { x: z.x + z.w * 0.12, y: R(H * 0.74), w: z.w * 0.76, h: capH };
      g.pop = { x: z.x + z.w - half, y: z.y, w: half, h: R(220 * u) };
  }
  for (const k of ['title', 'caption', 'pop']) for (const f of ['x', 'y', 'w', 'h']) g[k][f] = R(g[k][f]);
  return g;
}

module.exports = { geometry, safe };
