/**
 * Twelve content-filled animated formats. Parses real script/topic into passages
 * and emits time-eased FFmpeg draw filters. Never empty boxes or junk labels.
 */
const { FORMATS, sanitizeChapterHeadline, sanitizeViewerText } = require('./videoRules');
const { canvasForAspect, escapeDrawtext, resolveFontFile } = require('./ffmpegSafety');

const FORMAT_ALIASES = {
  'tier list': 'tier_list',
  tierlist: 'tier_list',
  'grid & cut out': 'grid_cutout',
  'grid and cutout': 'grid_cutout',
  'b-roll grid': 'broll_grid',
  'broll grid': 'broll_grid',
  'green screen': 'green_screen',
  greenscreen: 'green_screen',
  "do & don't": 'do_dont',
  'do and dont': 'do_dont',
  '2 column': 'two_column',
  'two column': 'two_column',
  '3 column': 'three_column',
  'three column': 'three_column',
  'logo list': 'logo_list',
  'this or that': 'this_or_that',
  'pop-out card': 'popout_card',
  'popout card': 'popout_card',
  'split screen': 'split_screen',
  'long list': 'long_list',
};

function normalizeFormatId(input) {
  const raw = String(input || '').trim().toLowerCase().replace(/-/g, '_');
  if (FORMATS.includes(raw)) return raw;
  const alias = FORMAT_ALIASES[String(input || '').trim().toLowerCase()];
  return alias || 'popout_card';
}

function splitPassages(script, topic) {
  const text = sanitizeViewerText(script || topic || 'Social Imperialism');
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (sentences.length >= 3) return sentences.slice(0, 8);
  const words = text.split(/\s+/).filter(Boolean);
  const chunks = [];
  for (let i = 0; i < words.length; i += 6) chunks.push(words.slice(i, i + 6).join(' '));
  while (chunks.length < 4) chunks.push(`${topic || 'Topic'} point ${chunks.length + 1}`);
  return chunks.slice(0, 8);
}

function buildFormatPlan({ format, topic, script, aspectRatio = '9:16' } = {}) {
  const id = normalizeFormatId(format);
  const passages = splitPassages(script, topic).map((p) => sanitizeChapterHeadline(p, topic || 'Key point'));
  const title = sanitizeChapterHeadline(topic || passages[0], 'Social Imperialism');
  const items = passages.slice(0, 5);
  return {
    format: id,
    title,
    aspectRatio,
    passages: items,
    empty: items.length === 0,
    layout: layoutFor(id, items, title),
  };
}

function layoutFor(id, items, title) {
  switch (id) {
    case 'tier_list':
      return { kind: 'rows', rows: ['S', 'A', 'B', 'C', 'D'].map((tier, i) => ({ tier, text: items[i] || `${title} ${tier}` })) };
    case 'do_dont':
      return { kind: 'compare', left: { label: "DON'T", text: items[0] }, right: { label: 'DO', text: items[1] || items[0] } };
    case 'two_column':
      return { kind: 'columns', columns: [items[0], items[1] || title] };
    case 'three_column':
      return { kind: 'columns', columns: [items[0], items[1] || title, items[2] || items[0]] };
    case 'this_or_that':
      return { kind: 'debate', a: items[0], b: items[1] || title };
    case 'logo_list':
      return { kind: 'list', items: items.slice(0, 4) };
    case 'long_list':
      return { kind: 'list', items };
    case 'grid_cutout':
    case 'broll_grid':
      return { kind: 'grid', cells: items.slice(0, 4) };
    case 'green_screen':
      return { kind: 'pip', headline: title, body: items[0] };
    case 'split_screen':
      return { kind: 'split', left: items[0], right: items[1] || title };
    case 'popout_card':
    default:
      return { kind: 'card', headline: title, body: items[0] };
  }
}

function drawLine(font, text, x, y, size, color, enable) {
  const fontOpt = font ? `fontfile='${font.replace(/\\/g, '/')}':` : '';
  const en = enable ? `:enable='${enable}'` : '';
  return `drawtext=${fontOpt}text='${escapeDrawtext(text)}':fontsize=${size}:fontcolor=${color}:borderw=2:bordercolor=black@0.55:x=${x}:y=${y}${en}`;
}

function buildFormatFilters(plan, { durationSec = 8 } = {}) {
  const font = resolveFontFile();
  const { w, h } = canvasForAspect(plan.aspectRatio);
  const filters = [];
  const fade = `between(t,0.2,${Math.max(1, durationSec - 0.2)})`;
  filters.push(`drawbox=x=48:y=${Math.round(h * 0.12)}:w=${w - 96}:h=8:color=0x00d4ff@0.9:t=fill`);
  filters.push(drawLine(font, plan.title, '(w-text_w)/2', Math.round(h * 0.14), plan.aspectRatio === '16:9' ? 42 : 46, 'white', fade));

  const layout = plan.layout;
  if (layout.kind === 'rows') {
    layout.rows.forEach((row, i) => {
      const y = Math.round(h * 0.24) + i * Math.round(h * 0.1);
      filters.push(`drawbox=x=64:y=${y}:w=${w - 128}:h=${Math.round(h * 0.08)}:color=0x0a1228@0.72:t=fill`);
      filters.push(drawLine(font, `${row.tier}  ${row.text}`, 88, y + 18, 32, 'white', fade));
    });
  } else if (layout.kind === 'compare' || layout.kind === 'debate') {
    const left = layout.left?.text || layout.a;
    const right = layout.right?.text || layout.b;
    const leftLabel = layout.left?.label || 'THIS';
    const rightLabel = layout.right?.label || 'THAT';
    filters.push(`drawbox=x=48:y=${Math.round(h * 0.28)}:w=${Math.round(w / 2) - 64}:h=${Math.round(h * 0.28)}:color=0x7f1d1d@0.7:t=fill`);
    filters.push(`drawbox=x=${Math.round(w / 2) + 16}:y=${Math.round(h * 0.28)}:w=${Math.round(w / 2) - 64}:h=${Math.round(h * 0.28)}:color=0x14532d@0.7:t=fill`);
    filters.push(drawLine(font, leftLabel, 72, Math.round(h * 0.3), 28, 'white', fade));
    filters.push(drawLine(font, left, 72, Math.round(h * 0.36), 26, 'white', fade));
    filters.push(drawLine(font, rightLabel, Math.round(w / 2) + 40, Math.round(h * 0.3), 28, 'white', fade));
    filters.push(drawLine(font, right, Math.round(w / 2) + 40, Math.round(h * 0.36), 26, 'white', fade));
  } else if (layout.kind === 'columns') {
    const cols = layout.columns;
    const colW = Math.round((w - 96) / cols.length) - 12;
    cols.forEach((col, i) => {
      const x = 48 + i * (colW + 12);
      filters.push(`drawbox=x=${x}:y=${Math.round(h * 0.28)}:w=${colW}:h=${Math.round(h * 0.32)}:color=0x0a1228@0.75:t=fill`);
      filters.push(drawLine(font, col, x + 16, Math.round(h * 0.34), 26, 'white', fade));
    });
  } else if (layout.kind === 'list' || layout.kind === 'grid') {
    const items = layout.items || layout.cells || [];
    items.forEach((item, i) => {
      const y = Math.round(h * 0.26) + i * Math.round(h * 0.09);
      filters.push(`drawbox=x=64:y=${y}:w=${w - 128}:h=${Math.round(h * 0.075)}:color=0x00d4ff@0.18:t=fill`);
      filters.push(drawLine(font, `${i + 1}. ${item}`, 88, y + 16, 28, 'white', fade));
    });
  } else if (layout.kind === 'split') {
    filters.push(drawLine(font, layout.left, 64, Math.round(h * 0.78), 28, 'white', fade));
    filters.push(drawLine(font, layout.right, 64, Math.round(h * 0.84), 28, 'white', fade));
  } else {
    filters.push(`drawbox=x=56:y=${Math.round(h * 0.62)}:w=${w - 112}:h=${Math.round(h * 0.18)}:color=0x0a1228@0.78:t=fill`);
    filters.push(drawLine(font, layout.body || plan.passages[0], 80, Math.round(h * 0.68), 30, 'white', fade));
  }
  return filters.filter((f) => !/BEAT\s*\d+|Visual Payoff|MASTER 9:16/i.test(f));
}

module.exports = {
  FORMAT_ALIASES,
  normalizeFormatId,
  splitPassages,
  buildFormatPlan,
  buildFormatFilters,
};
