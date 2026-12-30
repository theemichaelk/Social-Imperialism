'use strict';

/**
 * Layouts for the 12 studio format cards on a 1080x1920 canvas.
 * Every video panel and every text block gets its own rectangle, so graphics never sit on footage.
 */
const D = require('./draw');

const W = 1080;
const H = 1920;
const M = 48;
const TOP = 250;
const BOTTOM = 1560;
const CAPTION = { x: 60, y: 1590, w: 960, h: 200 };

const TIER_COLORS = { S: '#FF6B6B', A: '#FFA94D', B: '#FFD43B', C: '#8CE99A', D: '#74C0FC' };
const RED = '#E5484D';
const GREEN = '#1F9D63';

function theme(recipe) {
  const st = recipe && recipe.style;
  const p = (st && st.palette) || { bg: '#0B1220', surface: '#16213A', text: '#F5F7FB', accent: '#F5C04A', accent2: '#7FB2FF', onAccent: '#0B1220' };
  const f = (st && st.fonts) || { display: 'poppins', body: 'lato' };
  return { bg: p.bg, surface: p.surface, text: p.text, accent: p.accent, accent2: p.accent2, onAccent: p.onAccent || D.inkOn(p.accent), display: f.display, body: f.body, muted: D.hex(D.mix(p.text, p.surface, 0.3)), line: D.hex(D.mix(p.surface, p.text, 0.18)) };
}

function header(L, t, title, kicker) {
  if (kicker) {
    const k = D.clean(kicker).toUpperCase();
    const kw = Math.min(W - 2 * M, D.textWidth(k, t.body, 26) + 44);
    L.rect(M, 62, kw, 46, 23, t.accent);
    L.text(k, M + 22, 62, kw - 44, 46, { font: t.body, size: 26, color: t.onAccent, lines: 1 });
  }
  L.text(title, M, 118, W - 2 * M, 116, { font: t.display, size: 58, color: t.text, lines: 2, min: 30, gap: 1.08 });
}

function panel(slot, x, y, w, h, r = 28, extra = {}) {
  return { slot, x: Math.round(x), y: Math.round(y), w: Math.round(w / 2) * 2, h: Math.round(h / 2) * 2, r, ...extra };
}

function card(L, t, x, y, w, h, { fill = t.surface, r = 24, border } = {}) {
  L.rect(x, y, w, h, r, fill);
  if (border) L.stroke(x, y, w, h, r, 4, border);
}

function labelUnder(L, t, p, str, { fill = t.surface, color = t.text, h = 70, size = 32 } = {}) {
  const y = p.y + p.h + 10;
  L.rect(p.x, y, p.w, h, 18, fill);
  L.text(str, p.x + 14, y, p.w - 28, h, { font: t.body, size, color, align: 'center', lines: 2, min: 16 });
  return y + h;
}

const KICKERS = {
  tier_list: 'Tier list', grid_cutout: 'In focus', broll_grid: 'Breakdown', green_screen: 'Explained', do_dont: "Do & Don't",
  two_column: 'Head to head', three_column: 'Three pillars', logo_list: 'Top picks', this_or_that: 'This or that',
  pop_out_card: 'Did you know', split_screen: 'Up close', long_list: 'The list',
};

const LAYOUTS = {
  tier_list(c) {
    const { L, t, f, all, i } = c;
    const hh = 480;
    const hero = panel('a' + i, M, TOP, W - 2 * M, hh);
    const rowsY = TOP + hh + 130;
    const rowH = Math.floor((BOTTOM - rowsY - 32) / 5);
    // Current item callout between the hero and the board.
    const col = TIER_COLORS[f.tier] || t.accent;
    const cy = TOP + hh + 14;
    L.rect(M, cy, W - 2 * M, 100, 22, t.surface);
    L.rect(M, cy, 150, 100, 22, col);
    L.text(f.tier, M, cy, 150, 100, { font: t.display, size: 64, color: '#111111', align: 'center', lines: 1 });
    L.text(f.item, M + 172, cy + 8, W - 2 * M - 190, 46, { font: t.display, size: 38, color: t.text, lines: 1 });
    L.text(f.detail, M + 172, cy + 54, W - 2 * M - 190, 38, { font: t.body, size: 28, color: t.muted, lines: 1 });
    ['S', 'A', 'B', 'C', 'D'].forEach((tier, k) => {
      const y = rowsY + k * (rowH + 8);
      L.rect(M, y, W - 2 * M, rowH, 16, t.surface);
      L.rect(M, y, 130, rowH, 16, TIER_COLORS[tier]);
      L.text(tier, M, y, 130, rowH, { font: t.display, size: 70, color: '#111111', align: 'center', lines: 1 });
      const items = all.slice(0, i + 1).map((x, j) => ({ x, j })).filter((o) => o.x.tier === tier);
      const avail = W - 2 * M - 130 - 24;
      const iw = Math.min(420, Math.floor((avail - 10 * Math.max(0, items.length - 1)) / Math.max(1, items.length)));
      items.forEach((o, n) => {
        const x = M + 142 + n * (iw + 10);
        const active = o.j === i;
        L.rect(x, y + 12, iw, rowH - 24, 14, active ? TIER_COLORS[tier] : D.hex(D.mix(t.surface, t.text, 0.12)));
        const th = c.thumb('a' + o.j);
        let tx = x + 14;
        if (th) { L.image(th, x + 8, y + 20, rowH - 40, rowH - 40); tx = x + rowH - 20; }
        L.text(o.x.item, tx, y + 12, x + iw - tx - 12, rowH - 24, { font: t.body, size: 30, color: active ? '#111111' : t.text, lines: 2, min: 14 });
      });
    });
    return [hero];
  },

  grid_cutout(c) {
    const { L, t, all, i, f } = c;
    // A 2x2 grid of the examples, with the spotlighted subject cut out as a sticker below.
    const panels = [];
    const gw = (W - 2 * M - 16) / 2;
    const gh = 250;
    const cells = [0, 1, 2, 3].map((k) => (k < all.length ? { id: 'a' + k, j: k } : { id: 'b' + (k % all.length), j: k % all.length }));
    cells.forEach((cell, k) => {
      const x = M + (k % 2) * (gw + 16);
      const y = TOP + Math.floor(k / 2) * (gh + 16);
      const on = cell.j === i && cell.id[0] === 'a';
      if (on) L.rect(x - 6, y - 6, gw + 12, gh + 12, 26, t.accent);
      panels.push(panel(cell.id, x, y, gw, gh, 20, { dim: !on }));
    });
    const cy = TOP + 2 * gh + 16 + 44;
    const size = BOTTOM - cy - 20;
    const side = Math.min(size, 640);
    const cut = panel('a' + i, M + 16, cy, side, side, 90, { sticker: true, offset: 1.2 });
    L.shadow(cut.x - 16, cut.y - 16, cut.w + 32, cut.h + 32, 106, 22, 0.5);
    L.rect(cut.x - 4, cut.y - 4, cut.w + 32, cut.h + 32, 106, t.accent);
    L.rect(cut.x - 16, cut.y - 16, cut.w + 32, cut.h + 32, 106, '#FFFFFF');
    panels.push(cut);
    const tx = cut.x + cut.w + 40;
    const tw = W - M - tx;
    L.text(String(i + 1).padStart(2, '0'), tx, cy + 20, tw, 90, { font: t.display, size: 84, color: t.accent, lines: 1 });
    L.text(f.item, tx, cy + 130, tw, 200, { font: t.display, size: 50, color: t.text, lines: 3, valign: 'top', min: 24 });
    L.text(f.detail, tx, cy + 350, tw, side - 360, { font: t.body, size: 32, color: t.muted, lines: 5, valign: 'top', min: 18 });
    return panels;
  },

  broll_grid(c) {
    const { L, t, f, all, i } = c;
    const hero = panel('a' + i, M, TOP, W - 2 * M, 440);
    const y = TOP + 456;
    L.rect(M, y, W - 2 * M, 130, 24, t.surface);
    const stat = f.stat || String(i + 1).padStart(2, '0');
    L.rect(M + 14, y + 14, 230, 102, 18, t.accent);
    L.text(stat, M + 24, y + 14, 210, 102, { font: t.display, size: 50, color: t.onAccent, align: 'center', lines: 1, min: 20 });
    L.text(f.item, M + 266, y + 16, W - 2 * M - 286, 50, { font: t.display, size: 38, color: t.text, lines: 1 });
    L.text(f.detail, M + 266, y + 68, W - 2 * M - 286, 46, { font: t.body, size: 28, color: t.muted, lines: 1 });
    // A 2x2 grid: a second angle of this moment plus the neighbouring moments.
    const gy = y + 146;
    const others = all.map((_, j) => j).filter((j) => j !== i);
    const cells = [{ id: 'b' + i, j: i }];
    for (let k = 0; cells.length < 4; k += 1) {
      const j = others[k % others.length];
      cells.push({ id: (k < others.length ? 'a' : 'b') + j, j });
    }
    const gw = (W - 2 * M - 16) / 2;
    const ch = (BOTTOM - gy - 12) / 2;
    const panels = [hero];
    cells.forEach((cell, k) => {
      const on = cell.j === i;
      const p = panel(cell.id, M + (k % 2) * (gw + 16), gy + Math.floor(k / 2) * (ch + 12), gw, ch - 62, 18);
      panels.push(p);
      labelUnder(L, t, p, all[cell.j].item, { h: 52, size: 28, fill: on ? t.accent : t.surface, color: on ? t.onAccent : t.text });
    });
    return panels;
  },

  green_screen(c) {
    const { L, t, f, i } = c;
    if (c.presenter) {
      // Evidence fills the frame and the keyed presenter stands in front of it.
      const stage = panel('a' + i, M, TOP, W - 2 * M, 1040, 30, { stage: true });
      L.rect(stage.x - 8, stage.y - 8, stage.w + 16, stage.h + 16, 38, '#22C55E');
      const y = TOP + 1068;
      card(L, t, M, y, W - 2 * M, BOTTOM - y);
      L.rect(M + 24, y + 24, 140, 52, 26, '#22C55E');
      L.text((i + 1) + ' / ' + c.all.length, M + 24, y + 24, 140, 52, { font: t.body, size: 28, color: '#06210F', align: 'center', lines: 1 });
      L.text(f.item, M + 186, y + 16, W - 2 * M - 210, 70, { font: t.display, size: 48, color: t.text, lines: 1, min: 26 });
      L.text(f.detail, M + 24, y + 104, W - 2 * M - 48, BOTTOM - y - 120, { font: t.body, size: 38, color: t.muted, lines: 2, valign: 'top', min: 22 });
      return [stage];
    }
    const main = panel('a' + i, M, TOP, W - 2 * M, 820, 30);
    const y = TOP + 844;
    const pip = panel('b' + i, M, y, 360, BOTTOM - y, 40, { ring: '#22C55E' });
    L.rect(pip.x - 8, pip.y - 8, pip.w + 16, pip.h + 16, 48, '#22C55E');
    const x = M + 384;
    const w = W - M - x;
    card(L, t, x, y, w, BOTTOM - y);
    L.rect(x + 24, y + 24, 150, 50, 25, '#22C55E');
    L.text((i + 1) + ' / ' + c.all.length, x + 24, y + 24, 150, 50, { font: t.body, size: 28, color: '#06210F', align: 'center', lines: 1 });
    L.text(f.item, x + 24, y + 96, w - 48, 130, { font: t.display, size: 50, color: t.text, lines: 2, valign: 'top' });
    L.text(f.detail, x + 24, y + 240, w - 48, BOTTOM - y - 260, { font: t.body, size: 34, color: t.muted, lines: 3, valign: 'top' });
    return [main, pip];
  },

  do_dont(c) {
    const { L, t, f, i } = c;
    const half = (BOTTOM - TOP - 24) / 2;
    const panels = [];
    [["DON'T", f.dont || f.item, RED, 'b' + i, 'x'], ['DO', f.do || f.detail, GREEN, 'a' + i, 'v']].forEach(([tag, txt, col, slot, mark], k) => {
      const y = TOP + k * (half + 24);
      L.rect(M, y, W - 2 * M, half, 30, col);
      L.circle(M + 58, y + 56, 32, '#FFFFFF');
      drawMark(L, M + 58, y + 56, mark, col);
      L.text(tag, M + 108, y + 20, 300, 72, { font: t.display, size: 52, color: '#FFFFFF', lines: 1 });
      const p = panel(slot, M + 16, y + 108, W - 2 * M - 32, half - 124 - 92, 20);
      panels.push(p);
      L.text(txt, M + 28, p.y + p.h + 8, W - 2 * M - 56, 92, { font: t.body, size: 38, color: '#FFFFFF', align: 'center', lines: 2, min: 22 });
    });
    return panels;
  },

  two_column(c) {
    const { L, t, f, i, all } = c;
    const cw = (W - 2 * M - 24) / 2;
    L.rect(M, TOP, W - 2 * M, 84, 22, t.accent);
    L.text(f.item, M + 20, TOP, W - 2 * M - 40, 84, { font: t.display, size: 42, color: t.onAccent, align: 'center', lines: 1 });
    const panels = [];
    const score = (side) => all.slice(0, i + 1).filter((x) => x.winner === side).length;
    [['left', f.left, f.leftDetail, 'a' + i], ['right', f.right, f.rightDetail, 'b' + i]].forEach(([side, name, det, slot], k) => {
      const x = M + k * (cw + 24);
      const y = TOP + 104;
      const win = f.winner === side;
      card(L, t, x, y, cw, BOTTOM - y, { border: win ? t.accent : t.line });
      L.text(name, x + 16, y + 12, cw - 32, 80, { font: t.display, size: 42, color: win ? t.accent : t.text, align: 'center', lines: 1, min: 22 });
      const p = panel(slot, x + 16, y + 100, cw - 32, BOTTOM - y - 100 - 340, 20);
      panels.push(p);
      L.text(det, x + 20, p.y + p.h + 16, cw - 40, 150, { font: t.body, size: 34, color: t.text, align: 'center', lines: 3, min: 20 });
      const sy = BOTTOM - 150;
      L.rect(x + 16, sy, cw - 32, 130, 20, win ? t.accent : D.hex(D.mix(t.surface, t.text, 0.1)));
      L.text(win ? 'WINNER' : f.winner === 'tie' ? 'TIE' : 'SCORE', x + 26, sy + 12, cw - 52, 40, { font: t.body, size: 26, color: win ? t.onAccent : t.muted, align: 'center', lines: 1 });
      L.text(String(score(side)), x + 26, sy + 52, cw - 52, 66, { font: t.display, size: 56, color: win ? t.onAccent : t.text, align: 'center', lines: 1 });
    });
    return panels;
  },

  three_column(c) {
    const { L, t, all, i } = c;
    const gap = 14;
    const avail = W - 2 * M - gap * 2;
    const widths = [0, 1, 2].map((k) => avail * (k === i ? 0.44 : 0.28));
    const panels = [];
    let px = M;
    all.slice(0, 3).forEach((x, k) => {
      const cw = widths[k];
      const on = k === i;
      card(L, t, px, TOP, cw, BOTTOM - TOP, { border: on ? t.accent : t.line, fill: on ? D.hex(D.mix(t.surface, t.accent, 0.12)) : t.surface });
      L.circle(px + cw / 2, TOP + 62, 40, on ? t.accent : t.line);
      L.text(String(k + 1), px + cw / 2 - 40, TOP + 22, 80, 80, { font: t.display, size: 46, color: on ? t.onAccent : t.text, align: 'center', lines: 1 });
      L.text(x.item, px + 12, TOP + 116, cw - 24, 110, { font: t.display, size: on ? 44 : 34, color: on ? t.accent : t.text, align: 'center', lines: 2, min: 18 });
      const p = panel('a' + k, px + 12, TOP + 240, cw - 24, Math.max(600, BOTTOM - TOP - 240 - 200), 18, { dim: !on });
      panels.push(p);
      L.text(x.detail, px + 14, p.y + p.h + 24, cw - 28, BOTTOM - (p.y + p.h + 44), { font: t.body, size: on ? 36 : 28, color: on ? t.text : t.muted, align: 'center', valign: 'top', lines: 6, min: 18 });
      px += cw + gap;
    });
    return panels;
  },

  logo_list(c) {
    const { L, t, all, i } = c;
    const n = all.length;
    const rh = Math.min(200, Math.floor((BOTTOM - TOP - 420 - 12 * (n - 1)) / n));
    const listH = n * rh + 12 * (n - 1);
    const hero = panel('a' + i, M, TOP, W - 2 * M, BOTTOM - TOP - listH - 20);
    const y0 = TOP + hero.h + 20;
    all.forEach((x, k) => {
      const y = y0 + k * (rh + 12);
      const shown = k <= i;
      const on = k === i;
      card(L, t, M, y, W - 2 * M, rh, { fill: on ? D.hex(D.mix(t.surface, t.accent, 0.18)) : t.surface, border: on ? t.accent : undefined });
      const s = rh - 28;
      if (!shown) {
        L.rect(M + 14, y + 14, s, s, 20, t.line);
        L.text(String(k + 1), M + 14, y + 14, s, s, { font: t.display, size: 44, color: t.muted, align: 'center', lines: 1 });
        return;
      }
      const logo = c.logo(k);
      L.rect(M + 14, y + 14, s, s, 20, '#FFFFFF');
      if (logo) {
        const pad = s * 0.12;
        const sc = Math.min((s - 2 * pad) / logo.w, (s - 2 * pad) / logo.h);
        L.image(logo, M + 14 + (s - logo.w * sc) / 2, y + 14 + (s - logo.h * sc) / 2, logo.w * sc, logo.h * sc);
      } else {
        L.rect(M + 14, y + 14, s, s, 20, t.accent);
        L.text(x.item.charAt(0).toUpperCase(), M + 14, y + 14, s, s, { font: t.display, size: s * 0.55, color: t.onAccent, align: 'center', lines: 1 });
      }
      const tx = M + s + 36;
      const tw = W - M - tx - 20;
      L.text(x.item, tx, y + 12, tw, rh * 0.45, { font: t.display, size: 42, color: t.text, lines: 1, min: 22 });
      L.text(x.detail, tx, y + 12 + rh * 0.45, tw, rh * 0.4, { font: t.body, size: 28, color: t.muted, lines: 1, min: 16 });
    });
    return [hero];
  },

  this_or_that(c) {
    const { L, t, f, i, all } = c;
    L.rect(W / 2 - 140, TOP, 280, 56, 28, t.surface);
    L.text('ROUND ' + (i + 1) + ' OF ' + all.length, W / 2 - 130, TOP, 260, 56, { font: t.body, size: 28, color: t.text, align: 'center', lines: 1 });
    const cw = (W - 2 * M - 24) / 2;
    const panels = [];
    const y = TOP + 76;
    [['left', f.left, 'a' + i, '#3B82F6'], ['right', f.right, 'b' + i, '#EC4899']].forEach(([side, name, slot, col], k) => {
      const x = M + k * (cw + 24);
      L.rect(x, y, cw, 980, 32, col);
      const p = panel(slot, x + 14, y + 14, cw - 28, 780, 22);
      panels.push(p);
      L.text(name, x + 18, p.y + p.h + 12, cw - 36, 160, { font: t.display, size: 50, color: '#FFFFFF', align: 'center', lines: 2, min: 24 });
    });
    const oy = y + 1000;
    L.rect(M, oy, W - 2 * M, BOTTOM - oy, 26, t.surface);
    c.late = (L2) => {
      const side = f.winner === 'right' ? f.right : f.left;
      L2.rect(0, 0, W - 2 * M, BOTTOM - oy, 26, t.accent);
      L2.text('PICK: ' + side, 24, 14, W - 2 * M - 48, 70, { font: t.display, size: 44, color: t.onAccent, align: 'center', lines: 1, min: 22 });
      L2.text(f.detail, 24, 86, W - 2 * M - 48, BOTTOM - oy - 100, { font: t.body, size: 32, color: t.onAccent, align: 'center', lines: 2, min: 18 });
    };
    const said = String(c.spoken || '');
    const cut = said.slice(0, -2).search(/[.!?]\s[^.!?]*$/);
    const at = cut > 0 ? Math.min(0.85, Math.max(0.4, cut / said.length)) : 0.65;
    c.lateBox = { x: M, y: oy, w: W - 2 * M, h: BOTTOM - oy, at };
    L.text('OR', M, oy, W - 2 * M, BOTTOM - oy, { font: t.display, size: 96, color: t.accent, align: 'center', lines: 1 });
    return panels;
  },

  pop_out_card(c) {
    const { L, t, f, i, all } = c;
    const hero = panel('a' + i, M, TOP, W - 2 * M, 800, 32);
    const y = TOP + 830;
    const h = BOTTOM - y;
    // A stacked deck behind the card makes it read as a card popping out.
    L.rect(M + 70, y + 30, W - 2 * M - 140, h - 30, 36, D.hex(D.mix(t.surface, t.accent, 0.25)));
    L.rect(M + 40, y + 14, W - 2 * M - 80, h - 30, 36, D.hex(D.mix(t.surface, t.accent, 0.45)));
    c.late = (L2) => {
      const w = W - 2 * M;
      const ch = h - 24;
      L2.rect(0, 0, w, ch, 36, '#FFFFFF');
      L2.rect(10, 10, w - 20, ch - 20, 28, t.accent);
      L2.rect(w / 2 - 70, 26, 140, 40, 20, t.onAccent);
      L2.text((i + 1) + ' / ' + all.length, w / 2 - 70, 26, 140, 40, { font: t.body, size: 24, color: t.accent, align: 'center', lines: 1 });
      L2.text(f.stat || f.item, 36, 74, w - 72, 150, { font: t.display, size: 130, color: t.onAccent, align: 'center', lines: 1, min: 40 });
      if (f.stat) L2.text(f.item, 36, 232, w - 72, 64, { font: t.display, size: 48, color: t.onAccent, align: 'center', lines: 1, min: 24 });
      L2.text(f.detail, 40, f.stat ? 304 : 240, w - 80, ch - (f.stat ? 324 : 260), { font: t.body, size: 36, color: t.onAccent, align: 'center', lines: 2, min: 20 });
    };
    c.lateBox = { x: M, y, w: W - 2 * M, h, at: 0.05, pop: true };
    return [hero];
  },

  split_screen(c) {
    const { L, t, f, i } = c;
    // True 50/50: two equal halves of the full frame, with text in a seam band and the caption band.
    const head = 160;
    const seam = 12;
    const half = (BOTTOM + 10 - head - seam) / 2;
    L.rect(0, 0, W, head, 0, t.accent);
    L.text(f.item, M, 24, W - 2 * M, 70, { font: t.display, size: 56, color: t.onAccent, align: 'center', lines: 1, min: 28 });
    L.text(f.detail, M, 96, W - 2 * M, 48, { font: t.body, size: 34, color: t.onAccent, align: 'center', lines: 1, min: 20 });
    const top = panel('a' + i, 0, head, W, half, 0);
    L.rect(0, head + top.h, W, seam, 0, t.accent);
    const bottom = panel('b' + i, 0, head + top.h + seam, W, top.h, 0);
    return [top, bottom];
  },

  long_list(c) {
    const { L, t, all, i } = c;
    const hero = panel('a' + i, M, TOP, W - 2 * M, 470);
    const y0 = TOP + 490;
    const n = all.length;
    const rh = Math.floor((BOTTOM - y0 - 10 * (n - 1)) / n);
    all.forEach((x, k) => {
      const y = y0 + k * (rh + 10);
      const on = k === i;
      const shown = k <= i;
      card(L, t, M, y, W - 2 * M, rh, { fill: on ? t.accent : t.surface, r: 20 });
      const s = Math.min(rh - 20, 96);
      L.circle(M + 20 + s / 2, y + rh / 2, s / 2, on ? t.onAccent : shown ? t.accent : t.line);
      L.text(String(k + 1), M + 20, y + rh / 2 - s / 2, s, s, { font: t.display, size: s * 0.55, color: on ? t.accent : shown ? t.onAccent : t.muted, align: 'center', lines: 1 });
      const tx = M + 40 + s;
      const tw = W - M - tx - 20;
      if (!shown) return;
      if (on && rh > 100) {
        L.text(x.item, tx, y + 8, tw, rh * 0.5, { font: t.display, size: 40, color: t.onAccent, lines: 1, min: 20 });
        L.text(x.detail, tx, y + rh * 0.52, tw, rh * 0.4, { font: t.body, size: 28, color: t.onAccent, lines: 1, min: 16 });
      } else {
        L.text(x.item, tx, y, tw, rh, { font: t.body, size: 34, color: on ? t.onAccent : t.text, lines: 1, min: 18 });
      }
    });
    return [hero];
  },
};

function drawMark(L, cx, cy, mark, col) {
  const dot = (x, y) => L.circle(x, y, 4.5, col);
  if (mark === 'x') {
    for (let k = -12; k <= 12; k += 2) { dot(cx + k, cy + k); dot(cx + k, cy - k); }
  } else {
    for (let k = 0; k <= 10; k += 2) dot(cx - 14 + k, cy + k);
    for (let k = 0; k <= 20; k += 2) dot(cx - 4 + k, cy + 10 - k);
  }
}

function buildLayout(key, { recipe, title, beats, index, thumb = () => null, logo = () => null, presenter = false }) {
  const t = theme(recipe);
  const L = new D.Layer(W, H).fill(t.bg);
  const all = beats.map((b) => b.format);
  const c = { L, t, f: all[index], all, i: index, thumb, logo, presenter, spoken: beats[index].spoken, late: null, lateBox: null };
  if (key !== 'split_screen') header(L, t, title, KICKERS[key]);
  const panels = LAYOUTS[key](c);
  return { layer: L, panels, theme: t, late: c.late, lateBox: c.lateBox };
}

module.exports = { W, H, M, TOP, BOTTOM, CAPTION, LAYOUTS, buildLayout, theme, KICKERS };
