'use strict';

/**
 * Face-safe overlay placement. Pure geometry: no I/O.
 */

function intersects(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function union(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

function clampBox(b, width, height) {
  const x = Math.max(0, b.x);
  const y = Math.max(0, b.y);
  return { x, y, w: Math.max(0, Math.min(width, b.x + b.w) - x), h: Math.max(0, Math.min(height, b.y + b.h) - y) };
}

/** Pad a face box: extra headroom above, chin room below, margin on the sides. */
function padFace(face, width, height, padding = 0.18) {
  const px = Math.max(face.w * padding, width * 0.012);
  const top = Math.max(face.h * padding * 1.8, height * 0.01);
  const bottom = Math.max(face.h * padding, height * 0.01);
  return clampBox({ x: face.x - px, y: face.y - top, w: face.w + px * 2, h: face.h + top + bottom }, width, height);
}

/**
 * Collect padded face regions visible during [start, end].
 * Consecutive detections of the same moving face are joined into one swept region,
 * so overlays also avoid the path between sampled keyframes.
 */
function facesInWindow(analysis, start = 0, end = Infinity, { padding = 0.18 } = {}) {
  if (!analysis || !analysis.ok || !Array.isArray(analysis.frames)) return [];
  const { width, height } = analysis;
  const step = Number(analysis.step) || 1;
  const frames = analysis.frames.filter((f) => f.t >= start - step && f.t <= end + step);
  const regions = [];
  let prev = [];
  for (const frame of frames) {
    const cur = frame.faces.map((f) => ({ raw: f, box: padFace(f, width, height, padding) }));
    for (const c of cur) {
      const match = prev.find((p) => Math.hypot(p.raw.x - c.raw.x, p.raw.y - c.raw.y) < Math.max(p.raw.w, c.raw.w) * 1.5);
      regions.push(match ? union(match.box, c.box) : c.box);
    }
    prev = cur;
  }
  return mergeRegions(regions);
}

function mergeRegions(regions) {
  const out = [];
  for (const r of regions) {
    const idx = out.findIndex((o) => {
      const u = union(o, r);
      return intersects(o, r) && u.w * u.h <= (o.w * o.h + r.w * r.h) * 1.15;
    });
    if (idx >= 0) out[idx] = union(out[idx], r);
    else out.push({ ...r });
  }
  return out;
}

function safeArea(width, height) {
  const portrait = height > width * 1.2;
  return {
    top: Math.round(height * (portrait ? 0.08 : 0.04)),
    bottom: Math.round(height * (portrait ? 0.9 : 0.96)),
    left: Math.round(width * 0.03),
    right: Math.round(width * 0.97),
  };
}

function isClear(box, obstacles) {
  return obstacles.every((o) => !intersects(box, o));
}

function scaledBox(box, scale, anchorX) {
  const w = box.w * scale;
  const h = box.h * scale;
  const cx = anchorX == null ? box.x + box.w / 2 : anchorX;
  return { x: cx - w / 2, y: box.y, w, h };
}

/**
 * Choose a position for one overlay.
 * kind: 'caption' (must stay) or 'decor' (may be dropped).
 * Returns { action, box, scale, reason }.
 * action: keep | move | shrink | drop | band
 */
function placeOverlay(overlay, faces, { width, height, occupied = [], allowShrink = true, verticalOnly = false } = {}) {
  const kind = overlay.kind === 'caption' ? 'caption' : 'decor';
  const base = { x: overlay.x, y: overlay.y, w: overlay.w, h: overlay.h };
  const obstacles = faces.concat(occupied);
  if (isClear(base, obstacles)) return { action: 'keep', box: base, scale: 1, reason: 'original position is clear of faces' };

  const area = safeArea(width, height);
  const scales = allowShrink ? [1, 0.85, 0.72] : [1];
  const minScale = kind === 'caption' ? 0.6 : 0.72;
  if (allowShrink && kind === 'caption') scales.push(minScale);

  for (const scale of scales) {
    const sized = scaledBox(base, scale);
    const candidates = candidatePositions(base, sized, obstacles, area, width, height)
      .filter((c) => !verticalOnly || c.x === sized.x);
    for (const c of candidates) {
      if (isClear(c, obstacles)) {
        return {
          action: scale === 1 ? 'move' : 'shrink',
          box: c,
          scale,
          reason: (scale === 1 ? 'moved' : 'shrunk to ' + Math.round(scale * 100) + '% and moved') + ' to a face-free zone',
        };
      }
    }
  }
  if (kind === 'decor') return { action: 'drop', box: null, scale: 0, reason: 'no face-free position; decorative overlay dropped' };
  return { action: 'band', box: null, scale: 1, reason: 'no face-free position; captions need a dedicated band' };
}

function candidatePositions(base, sized, obstacles, area, width, height) {
  const gap = Math.max(4, Math.round(height * 0.008));
  const ys = new Set([base.y, area.bottom - sized.h, area.top]);
  for (const o of obstacles) {
    ys.add(o.y + o.h + gap);
    ys.add(o.y - sized.h - gap);
  }
  const xs = [sized.x, (width - sized.w) / 2, area.left, area.right - sized.w];
  const out = [];
  for (const y of ys) {
    if (y < area.top - 0.5 || y + sized.h > area.bottom + 0.5) continue;
    for (const x of xs) {
      if (x < 0 || x + sized.w > width) continue;
      out.push({ x, y, w: sized.w, h: sized.h });
    }
  }
  // Prefer small vertical moves and keep the horizontal anchor.
  const cost = (c) => Math.abs(c.y - base.y) + Math.abs(c.x - sized.x) * 1.5;
  return out.sort((a, b) => cost(a) - cost(b));
}

/**
 * Last resort: shrink the picture into the top of the frame and reserve a solid band below it.
 */
function reserveBand(width, height, fraction = 0.16) {
  const even = (n) => Math.max(2, Math.floor(n / 2) * 2);
  const bandH = even(height * fraction);
  const picH = even(height - bandH);
  const picW = even(width * (picH / height));
  return { picW, picH, picX: even((width - picW) / 2), bandY: picH, bandH: height - picH };
}

function bandFilter(width, height, band, color = '0x071124') {
  return 'scale=' + band.picW + ':' + band.picH + ',setsar=1,pad=' + width + ':' + height + ':' + band.picX + ':0:color=' + color;
}

module.exports = {
  intersects, union, clampBox, padFace, facesInWindow, mergeRegions, safeArea, isClear,
  placeOverlay, reserveBand, bandFilter,
};
