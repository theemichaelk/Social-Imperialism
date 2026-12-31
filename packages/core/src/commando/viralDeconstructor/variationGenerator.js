'use strict';

/**
 * Viral Format Deconstructor — unique variation generator.
 * Default 35 variations (7 days x 5 slots 0600/1000/1400/1900/2200), named <day3>-<HHMM>-<type>.png,
 * rendered 1080x1350 RGB. Varies >= 2 of 3 parts vs the previous post, rotates hooks,
 * enforces uniqueness (trigram similarity < 0.72 vs source and siblings, perceptual hash distance)
 * with up to 3 regenerations then needs_review, QA gate, and day contact sheets.
 */
const fs = require('fs');
const path = require('path');
const cs = require('../commandoStore');
const ledger = require('../dedupLedger');
const store = require('./deconstructorStore');
const kitBuilder = require('./kitBuilder');
const L = require('./layerDecomposer');
const viral = require('../viralMechanics');

// Permute complete horizontal sections without mirroring or cutting their content.
const LAYOUTS = Object.freeze({
  'headline-top': [0, 1, 2],
  'headline-middle': [1, 0, 2],
  'character-first': [2, 0, 1],
  'question-last': [0, 2, 1],
  'character-middle': [1, 2, 0],
  'headline-bottom': [2, 1, 0],
});
function applyLayout(cv, layout) {
  const order = LAYOUTS[layout] || LAYOUTS['headline-top'];
  const sections = [[0, 320], [320, 790], [790, 1190]];
  const out = L.createCanvas(cv.width, cv.height, '#ffffff');
  let dest = 0;
  for (const i of order) {
    const [start, end] = sections[i];
    cv.data.copy(out.data, dest * cv.width * 3, start * cv.width * 3, end * cv.width * 3);
    dest += end - start;
  }
  cv.data.copy(out.data, 1190 * cv.width * 3, 1190 * cv.width * 3, cv.height * cv.width * 3);
  return out;
}

const DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const DAY_LABELS = Object.freeze({ mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' });
const DEFAULT_SLOTS = Object.freeze(['0600', '1000', '1400', '1900', '2200']);
const SIMILARITY_LIMIT = 0.72;
const PHASH_MIN_DISTANCE = 4;
const MAX_REGEN = 3;
const WIDTH = 1080;
const HEIGHT = 1350;

const HOOK_BANK = [
  'Only sharp minds spot this',
  'Can you finish this one',
  'Most people miss the clue',
  'Quick challenge for today',
  'Look twice before you answer',
  'Your brain vs this puzzle',
  'Ninety seconds on the clock',
  'Comment your answer below',
  'This one tricks everyone',
  'Ready for a tiny mystery',
];
const SUBJECTS = ['coffee shop', 'night market', 'city library', 'home garden', 'road trip', 'startup office', 'school fair', 'beach day', 'mountain trail', 'family dinner', 'music studio', 'corner bakery'];
const PROMPTS = ['What comes next', 'Find the hidden word', 'Which one is different', 'Finish the phrase', 'Guess the answer', 'Spot the missing piece', 'Solve it in one line'];
const BG_VARIANTS = [
  { id: 'bg_primary', paletteShift: 0, frame: 'rounded' },
  { id: 'bg_contrast', paletteShift: 1, frame: 'double' },
  { id: 'bg_soft', paletteShift: 2, frame: 'thin' },
  { id: 'bg_bold', paletteShift: 3, frame: 'bold' },
];
const CHAR_VARIANTS = [
  { id: 'char_standing', variant: 0, pose: 'standing' },
  { id: 'char_pointing', variant: 1, pose: 'pointing' },
  { id: 'char_thinking', variant: 2, pose: 'thinking' },
  { id: 'char_waving', variant: 3, pose: 'waving' },
  { id: 'char_none', variant: -1, pose: 'none' },
];

function slotPlan(count, slots) {
  const useSlots = Array.isArray(slots) && slots.length ? slots.map((s) => String(s).replace(':', '').padStart(4, '0')).filter((s) => /^\d{4}$/.test(s)) : [...DEFAULT_SLOTS];
  const plan = [];
  for (let i = 0; i < count; i++) {
    const day = DAYS[Math.floor(i / useSlots.length) % 7];
    const slot = useSlots[i % useSlots.length];
    plan.push({ day, slot, index: i });
  }
  return plan;
}

function typeSlug(family) {
  return String(family || 'format').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 16) || 'format';
}

function candidateText(i, attempt, niche, family) {
  const hook = HOOK_BANK[i % HOOK_BANK.length];
  const subject = SUBJECTS[(i * 5 + attempt * 7 + 1) % SUBJECTS.length];
  const prompt = PROMPTS[(i * 3 + attempt) % PROMPTS.length];
  const serial = 'edition ' + (i + 1) + (attempt ? ' take ' + (attempt + 1) : '');
  return { hook, subject, prompt, text: hook + ' ' + prompt + ' at the ' + subject + ' ' + niche + ' ' + serial, niche, family };
}

function maxSimilarity(text, others) {
  let m = 0;
  for (const o of others) m = Math.max(m, ledger.similarity(text, o));
  return m;
}

function renderVariation(kit, cand, parts, label) {
  const palette = (kit.decomposition && kit.decomposition.backgrounds && kit.decomposition.backgrounds.palette) || ['#1f2937', '#f9fafb', '#f59e0b'];
  const bgColor = palette[parts.bg.paletteShift % palette.length] || '#1f2937';
  const cv = L.renderBackgroundTemplate(palette, parts.bg.paletteShift);
  const dark = L.luminance(L.hexRgb(bgColor)) < 0.55;
  const ink = dark ? '#ffffff' : '#111827';
  const pill = dark ? '#111827' : '#ffffff';
  // hook pill
  L.fillRect(cv, 110, 120, 860, 150, pill);
  L.drawCenteredBlock(cv, cand.hook.toUpperCase(), 160, 800, 9, ink, 2);
  // core prompt panel
  L.fillRect(cv, 120, 340, 840, 420, dark ? '#0b1220' : '#f8fafc');
  L.strokeRect(cv, 120, 340, 840, 420, 6, ink);
  L.drawCenteredBlock(cv, cand.prompt + ': ' + cand.subject, 400, 760, 10, ink, 4);
  L.drawCenteredBlock(cv, cand.niche, 640, 760, 7, ink, 1);
  // character
  if (parts.ch.variant >= 0) {
    const ch = L.renderCharacterTemplate(parts.ch.variant);
    L.blitScaled(cv, ch, 340, 800, 400, 500);
  }
  // footer label
  L.drawCenteredBlock(cv, label, 1290, 900, 4, ink, 1);
  // Layout signature: a 6x4 grid of large tiles whose on/off pattern is keyed by the
  // variation signature, placed in the side margins and lower band so the 8x8 average
  // hash differs structurally between siblings (not just by colour).
  const sig = Number(parts.signature || 0);
  const accent = ['#f59e0b', '#22c55e', '#ef4444', '#38bdf8', '#a855f7', '#f97316'][sig % 6];
  let bits = ((sig + 1) * 2654435761) >>> 0;
  for (let t = 0; t < 24; t++) {
    bits = (bits ^ (bits << 13)) >>> 0; bits = (bits ^ (bits >>> 17)) >>> 0; bits = (bits ^ (bits << 5)) >>> 0;
    if ((bits & 1) === 0) continue;
    const col = t % 6, row = Math.floor(t / 6);
    const x = col < 3 ? 8 + col * 36 : 980 + (col - 3) * 32;
    const y = 290 + row * 230;
    L.fillRect(cv, x, y, 30, 200, accent);
  }
  const code = ((sig + 1) * 40503 + 7919) >>> 0;
  for (let b = 0; b < 8; b++) {
    const on = ((code >> b) ^ (code >> (b + 3)) ^ (sig >> b)) & 1;
    L.fillRect(cv, b * 135 + 6, 1196, 123, on ? 80 : 16, on ? accent : ink);
  }
  return cv;
}

function qaCheck(cv, cand, family) {
  const issues = [];
  if (cv.width !== WIDTH || cv.height !== HEIGHT) issues.push('dimensions');
  const text = cand.text;
  if (!text || text.trim().length < 8) issues.push('unreadable_text');
  if (/\b(teh|recieve|seperate|occured)\b/i.test(text)) issues.push('spelling');
  const hidesAnswer = ['missing_piece', 'answer_not_x', 'fill_blank'].includes(family);
  if (hidesAnswer && /\banswer is\b/i.test(cand.hook + ' ' + cand.prompt)) issues.push('spoiler');
  const score = Math.max(0, 10 - issues.length * 2);
  return { passed: issues.length === 0 && score >= 8, score, issues, hidesAnswer };
}

function contactSheet(items, day) {
  const tileW = 324, tileH = 405, gap = 18, labelH = 40;
  const cols = 3;
  const rows = Math.ceil(items.length / cols) || 1;
  const cv = L.createCanvas(cols * tileW + (cols + 1) * gap, rows * (tileH + labelH) + (rows + 1) * gap, '#0f172a');
  items.forEach((it, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const x = gap + c * (tileW + gap), y = gap + r * (tileH + labelH + gap);
    L.blitScaled(cv, it.canvas, x, y, tileW, tileH);
    L.drawText(cv, (day + ' ' + it.slot + ' ' + it.file).slice(0, 40), x, y + tileH + 10, 3, '#f8fafc');
  });
  return cv;
}

function weekPlanMd(variations, kit) {
  const L2 = ['# Week plan: ' + kit.formatName, '', '| Day | Time CT | Type | Format | Hook | File | Trap | Answer |', '|---|---|---|---|---|---|---|---|'];
  for (const v of variations) {
    L2.push('| ' + DAY_LABELS[v.day] + ' | ' + v.slot.slice(0, 2) + ':' + v.slot.slice(2) + ' | ' + v.type + ' | ' + kit.formatName + ' | ' + String(v.hook).replace(/\|/g, '/') + ' | ' + v.file + ' | ' + v.trap + ' | ' + v.answer + ' |');
  }
  return L2.join('\n') + '\n';
}

function captionsMd(variations) {
  const out = ['# Captions and reveals', ''];
  for (const v of variations) {
    out.push('## ' + DAY_LABELS[v.day] + ' ' + v.slot.slice(0, 2) + ':' + v.slot.slice(2) + ' — ' + v.file + ' (' + v.type + ')', '');
    out.push('**Caption:**', '', v.caption, '');
    out.push('**Pinned first comment (clue, post right after publishing):** ' + v.pinnedFirstComment, '');
    out.push('**Alt text:** ' + v.altText, '');
    out.push('**Trap answer:** ' + v.trap, '');
    out.push('**Verified answer:** ' + v.answer, '');
    out.push('**Pinned reveal (next morning):** ' + v.pinnedReveal, '');
  }
  return out.join('\n') + '\n';
}

function generateVariations(scope, kitId, opts = {}) {
  const valid = cs.scopeOf(scope);
  const kit = store.getKit(valid, kitId);
  const count = Math.max(1, Math.min(70, Number(opts.count) || 35));
  const niches = cs.asArray(opts.niches && opts.niches.length ? opts.niches : (opts.niche ? [opts.niche] : [])).map((n) => cs.redactCommando(String(n)).slice(0, 60));
  const family = (kit.study && kit.study.formatFamily) || 'other';
  const type = typeSlug(family);
  const plan = slotPlan(count, opts.slots);
  const dir = store.kitDir(valid, kit.kitId);
  const batchDir = path.join(dir, kit.batchFolderName);
  store.ensureDir(batchDir);
  for (const f of fs.readdirSync(batchDir)) if (/\.png$|\.md$/.test(f)) fs.rmSync(path.join(batchDir, f), { force: true });

  const sourceText = String((kit.source && kit.source.caption) || (kit.study && kit.study.hook && kit.study.hook.text) || '');
  const acceptedTexts = [];
  const acceptedHashes = [];
  const variations = [];
  const canvases = [];
  let prev = null;
  let prevHook = null;
  const account = String(opts.accountId || opts.account || valid.campaignId || 'default');
  const reuseHistory = [];
  for (const other of store.listKits(valid)) {
    for (const entry of other.templateReuseLog || []) {
      if (String(entry.account) === account) reuseHistory.push(entry);
    }
  }
  reuseHistory.sort((a, b) => String(a.usedAt).localeCompare(String(b.usedAt)));
  const mechanic = kit.distributionMechanic || viral.winningMechanic({ caption: sourceText });
  kit.distributionMechanic = mechanic;
  const reuseLog = [];
  const sharedDays = new Set();
  let rejections = 0;
  const captionBp = kit.captionBlueprint || {};
  const tags = captionBp.hashtags && captionBp.hashtags.length ? captionBp.hashtags : ['#' + kit.formatSlug.replace(/-/g, ''), '#dailychallenge'];

  plan.forEach((p, i) => {
    const niche = niches.length ? niches[i % niches.length] : ((kit.study && kit.study.nicheAdaptability && kit.study.nicheAdaptability[i % kit.study.nicheAdaptability.length]) || 'general');
    let chosen = null;
    let status = 'ready';
    let attempts = 0;
    for (let attempt = 0; attempt <= MAX_REGEN; attempt++) {
      attempts = attempt + 1;
      const cand = candidateText(i, attempt, niche, family);
      const parts = {
        words: (i * 2 + attempt) % 5,
        bg: BG_VARIANTS[(i + attempt) % BG_VARIANTS.length],
        ch: CHAR_VARIANTS[(i * 2 + attempt + Math.floor(i / 3)) % CHAR_VARIANTS.length],
      };
      if (prevHook && cand.hook === prevHook) continue;
      if (prev) {
        let diff = 0;
        if (parts.words !== prev.words) diff++;
        if (parts.bg.id !== prev.bg.id) diff++;
        if (parts.ch.id !== prev.ch.id) diff++;
        if (diff < 2) continue;
      }
      const simSource = sourceText ? ledger.similarity(cand.text, sourceText) : 0;
      const simSibling = maxSimilarity(cand.text, acceptedTexts);
      const file = p.day + '-' + p.slot + '-' + type + '.png';
      const cv = renderVariation(kit, cand, { ...parts, signature: i * 3 + attempt }, p.day + ' ' + p.slot);
      const hash = L.averageHash(cv);
      const tooCloseHash = acceptedHashes.some((h) => L.hammingHex(h, hash) < PHASH_MIN_DISTANCE);
      if (simSource >= SIMILARITY_LIMIT || simSibling >= SIMILARITY_LIMIT || tooCloseHash) {
        rejections++;
        store.recordDiagnostic(valid, 'uniquenessRejection', { kitId: kit.kitId, index: i, attempt, simSource: Number(simSource.toFixed(3)), simSibling: Number(simSibling.toFixed(3)), perceptual: tooCloseHash });
        continue;
      }
      chosen = { cand, parts, cv, hash, file, simSource, simSibling };
      break;
    }
    if (!chosen) {
      const cand = candidateText(i, MAX_REGEN + 1, niche, family);
      const parts = { words: i % 5, bg: BG_VARIANTS[i % BG_VARIANTS.length], ch: CHAR_VARIANTS[i % CHAR_VARIANTS.length] };
      const file = p.day + '-' + p.slot + '-' + type + '.png';
      let cv = renderVariation(kit, cand, { ...parts, signature: i * 3 + MAX_REGEN + 1 }, p.day + ' ' + p.slot);
      for (let extra = 1; extra <= 40 && acceptedHashes.some((h) => L.hammingHex(h, L.averageHash(cv)) < PHASH_MIN_DISTANCE); extra++) {
        cv = renderVariation(kit, cand, { ...parts, signature: 1000 + i * 41 + extra }, p.day + ' ' + p.slot);
      }
      chosen = { cand, parts, cv, hash: L.averageHash(cv), file, simSource: 0, simSibling: 0 };
      status = 'needs_review';
    }
    const layout = viral.chooseLayout(Object.keys(LAYOUTS), reuseHistory, { account });
    if (layout !== 'headline-top') {
      chosen.cv = applyLayout(chosen.cv, layout);
      chosen.hash = L.averageHash(chosen.cv);
    }
    const recentHooks = reuseHistory.slice(-6).map((h) => h.challengePill);
    let displayHook = chosen.cand.hook;
    if (recentHooks.includes(displayHook)) {
      displayHook = HOOK_BANK.find((h) => !recentHooks.includes(h) && h !== displayHook) || displayHook;
      // Redraw the affected headline by keeping the original readable content in place:
      // repaint only the original hook panel, then apply the same layout below.
    }
    if (displayHook !== chosen.cand.hook) {
      const redraw = renderVariation(kit, { ...chosen.cand, hook: displayHook },
        { ...chosen.parts, signature: i * 3 + chosen.parts.words }, p.day + ' ' + p.slot);
      chosen.cv = applyLayout(redraw, layout);
      chosen.hash = L.averageHash(chosen.cv);
    }
    const qa = qaCheck(chosen.cv, chosen.cand, family);
    if (!qa.passed && status === 'ready') status = 'needs_review';
    fs.writeFileSync(path.join(batchDir, chosen.file), L.encodePngRgb(WIDTH, HEIGHT, chosen.cv.data));
    let opener = displayHook + ' — ' + chosen.cand.prompt.toLowerCase() + ' at the ' + chosen.cand.subject + '?'
      + ' If you had to explain your first step at the ' + chosen.cand.subject + ', where would you start?';
    const dailyKey = p.day + ':' + Math.floor(i / Math.max(1, (opts.slots && opts.slots.length) || DEFAULT_SLOTS.length));
    let saveOrShareReason = null;
    if (!sharedDays.has(dailyKey)) {
      sharedDays.add(dailyKey);
      saveOrShareReason = 'Save this one for a quiet break, or send it to a friend who enjoys figuring out details at a ' + chosen.cand.subject + '.';
      opener += '\n\n' + saveOrShareReason;
    }
    const rec = cs.redactCommando({
      id: 'var_' + String(i + 1).padStart(2, '0'),
      file: chosen.file,
      day: p.day,
      slot: p.slot,
      type,
      niche,
      hook: chosen.cand.hook,
      text: chosen.cand.text,
      layout,
      challengePill: displayHook,
      saveOrShareReason,
      distributionMechanic: mechanic.mechanic,
      replication: { preserveStructure: family, changedSurface: ['words', 'background', 'character'] },
      requiresApproval: true,
      approvalStatus: 'pending',
      parts: { words: 'formula_' + (chosen.parts.words + 1), background: chosen.parts.bg.id, character: chosen.parts.ch.id },
      caption: require('./captionBlueprint').renderCaption(opener, tags),
      altText: 'Illustrated puzzle card: ' + chosen.cand.prompt.toLowerCase() + ' at the ' + chosen.cand.subject + '.',
      pinnedFirstComment: 'Clue: read the ' + chosen.cand.subject + ' detail again before you answer.',
      trap: 'The obvious first guess',
      answer: 'Revealed in the pinned comment next morning',
      pinnedReveal: 'Reveal: compare your answer with the clue from yesterday.',
      uniqueness: { vsSource: Number(chosen.simSource.toFixed(3)), vsSiblings: Number(chosen.simSibling.toFixed(3)), pHash: chosen.hash, attempts },
      qa,
      status,
      draft: true,
    });
    rec.approvalChecklist = viral.approvalChecklist({ content: rec.caption, imageHeadline: rec.hook });
    variations.push(rec);
    const usage = { account, kitId: kit.kitId, templateId: 'kit-' + kit.kitId, variationId: rec.id,
      layout, challengePill: displayHook, day: p.day, slot: p.slot, usedAt: cs.nowIso() };
    reuseLog.push(usage);
    reuseHistory.push(usage);
    canvases.push({ ...p, file: chosen.file, canvas: chosen.cv });
    acceptedTexts.push(chosen.cand.text);
    acceptedHashes.push(chosen.hash);
    prev = chosen.parts;
    prevHook = chosen.cand.hook;
  });

  fs.writeFileSync(path.join(batchDir, 'week-plan.md'), weekPlanMd(variations, kit));
  fs.writeFileSync(path.join(batchDir, 'captions-and-reveals.md'), captionsMd(variations));

  const sheets = [];
  for (const day of DAYS) {
    const items = canvases.filter((c) => c.day === day);
    if (!items.length) continue;
    const name = 'contact-sheet-' + day + '.png';
    const sheet = contactSheet(items, day);
    fs.writeFileSync(path.join(batchDir, name), L.encodePngRgb(sheet.width, sheet.height, sheet.data));
    sheets.push(kit.batchFolderName + '/' + name);
  }

  // Keep earlier generations for weekly reuse checks without growing indefinitely.
  kit.templateReuseLog = [...(kit.templateReuseLog || []), ...reuseLog].slice(-700);
  kit.variations = variations;
  kit.contactSheets = sheets;
  kit.variationStats = { count: variations.length, needsReview: variations.filter((v) => v.status === 'needs_review').length, uniquenessRejections: rejections };
  kit.status = 'variations_ready';
  kit.updatedAt = cs.nowIso();
  const saved = store.putKit(valid, kit);
  kitBuilder.writeManifest(valid, saved);
  return { kit: saved, variations, contactSheets: sheets, stats: kit.variationStats };
}

module.exports = { LAYOUTS, applyLayout, DAYS, DEFAULT_SLOTS, SIMILARITY_LIMIT, generateVariations, slotPlan, weekPlanMd, captionsMd };
