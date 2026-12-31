'use strict';

/**
 * Viral Format Deconstructor — local kit builder mirroring the owner's Drive puzzle folder:
 *   "<Format name> format kit"/
 *     "Background "/  "Character "/  "Words"/   (trailing spaces preserved on Background / Character)
 *     format-blueprint.md, caption-blueprint.md, source/, "<format-slug> generation prompt.md",
 *     kit-manifest.json, "<Batch name> - v1"/ (week-plan.md, captions-and-reveals.md, images)
 */
const fs = require('fs');
const path = require('path');
const cs = require('../commandoStore');
const store = require('./deconstructorStore');
const layers = require('./layerDecomposer');

const BACKGROUND_DIR = 'Background ';
const CHARACTER_DIR = 'Character ';
const WORDS_DIR = 'Words';
const SOURCE_DIR = 'source';
const KIT_FOLDERS = Object.freeze({ background: BACKGROUND_DIR, character: CHARACTER_DIR, words: WORDS_DIR, source: SOURCE_DIR });

function slugify(s) {
  return String(s || 'format').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'format';
}
function safeFolderLabel(s, fallback) {
  const v = String(s || '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return v || fallback;
}

function md(lines) { return lines.join('\n') + '\n'; }

function formatBlueprintMd(kit) {
  const s = kit.study || {};
  const d = kit.decomposition || {};
  const L = [];
  L.push('# Format blueprint: ' + (s.formatName || 'Viral format'), '');
  L.push('- Format family: ' + (s.formatFamily || 'other'));
  L.push('- Hook: ' + ((s.hook && s.hook.text) || '') + ' (' + ((s.hook && s.hook.type) || '') + ')');
  L.push('- Aspect ratio: ' + ((s.analysis && s.analysis.aspectRatio) || 'unknown'));
  L.push('- Comment trigger: ' + (s.commentTrigger || ''));
  L.push('- Pacing: ' + (s.pacing || ''), '');
  L.push('## Visual hierarchy');
  for (const v of s.visualHierarchy || []) L.push('- ' + v);
  L.push('', '## Engagement psychology');
  for (const v of s.engagementPsychology || []) L.push('- ' + v);
  L.push('', '## Niche adaptability');
  for (const v of s.nicheAdaptability || []) L.push('- ' + v);
  L.push('', '## Risks');
  for (const v of s.risks || []) L.push('- ' + v);
  L.push('', '## 3-part breakdown', '', '### Words');
  for (const b of (d.words && d.words.blocks) || []) L.push('- [' + b.role + ' / ' + b.zone + '] ' + b.text);
  L.push('', 'Formulas:');
  for (const f of (d.words && d.words.formulas) || []) L.push('- ' + f.pattern);
  L.push('', '### Backgrounds');
  const bg = d.backgrounds || {};
  L.push('- Palette: ' + (bg.palette || []).join(', '));
  L.push('- Style: ' + (bg.style || '') + '; texture: ' + (bg.texture || ''));
  L.push('- Canvas: 1080x1350; safe zones: ' + JSON.stringify(bg.safeZones || {}));
  L.push('', '### Characters');
  if (d.characters && d.characters.present) for (const c of d.characters.items || []) L.push('- ' + c.subject + ' (' + c.kind + ', ' + c.pose + ', ' + c.gesture + ')');
  else L.push('- characters: none');
  L.push('', '## Remix ideas (score >= 8/10)');
  for (const r of s.remixIdeas || []) L.push('- (' + r.score + ') ' + r.idea);
  L.push('', '## Plan');
  (s.plan || []).forEach((p, i) => L.push((i + 1) + '. ' + p));
  L.push('', '## Layout spec', '- Output: 1080x1350 RGB PNG', '- Words top, prompt middle, character lower, label footer');
  return md(L);
}

function captionBlueprintMd(kit) {
  const c = kit.captionBlueprint || {};
  const L = [];
  L.push('# Caption blueprint: ' + ((kit.study && kit.study.formatName) || 'Viral format'), '');
  L.push('- Structure: ' + (c.structure || []).join(' -> '));
  L.push('- Line breaks: ' + (c.lineBreaks || 0));
  L.push('- Spacer pattern: ' + (c.spacerPattern || ''));
  L.push('- Comment trigger: ' + (c.commentTrigger || ''));
  L.push('- CTA: ' + (c.cta || ''));
  L.push('- Hashtags: ' + ((c.hashtags || []).join(' ') || '(none detected)'));
  L.push('- First-comment tie-in: ' + (c.firstCommentTieIn || ''));
  L.push('- Reveal timing: ' + (c.revealTiming || ''));
  L.push('- Compliant: ' + (c.compliant === false ? 'no — review engagement bait flags' : 'yes'));
  for (const f of c.engagementBaitFlags || []) L.push('  - ' + f);
  L.push('', '## Templates');
  for (const t of c.templates || []) {
    L.push('', '### ' + t.id + ' — ' + t.description, '', '~~~', t.template, '~~~');
  }
  return md(L);
}

function promptMd(kit) {
  const s = kit.study || {};
  return md([
    '# ' + (s.formatName || 'Viral format') + ' generation prompt',
    '',
    'Rebuild this format as an original 1080x1350 post.',
    '- Pick one Words formula from Words/ and fill [SLOT] tokens with new niche wording.',
    '- Pick one clean background from "Background ".',
    '- Pick one owned character from "Character " (never a source person).',
    '- Vary at least 2 of the 3 parts versus the previous post; never repeat a hook back-to-back.',
    '- Caption: unique opener + 7 single-dot spacer lines + hashtag line.',
    '- Reject near-duplicates (text similarity >= 0.72) of the source or sibling variations.',
  ]);
}

function listTree(dir, rel = '') {
  const out = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { out.push({ path: r, type: 'dir' }); out.push(...listTree(path.join(dir, e.name), r)); }
    else out.push({ path: r, type: 'file', sizeBytes: fs.statSync(path.join(dir, e.name)).size });
  }
  return out;
}

/**
 * Build the local kit for a job. Returns kit record.
 */
function buildKit(scope, job, opts = {}) {
  const valid = cs.scopeOf(scope);
  const kitId = job.kitId;
  const dir = store.kitDir(valid, kitId);
  const study = job.study || {};
  const formatName = safeFolderLabel(opts.formatName || study.formatName, 'Viral format');
  const slug = slugify(formatName);
  const batchName = safeFolderLabel(opts.batchName, 'Week 1 ' + slug) + ' - v1';
  store.ensureDir(dir);
  for (const f of [BACKGROUND_DIR, CHARACTER_DIR, WORDS_DIR, SOURCE_DIR]) store.ensureDir(path.join(dir, f));
  store.ensureDir(path.join(dir, batchName));

  const kit = {
    kitId,
    jobId: job.jobId,
    formatName,
    formatSlug: slug,
    rootFolderName: formatName + ' format kit',
    batchFolderName: batchName,
    status: 'kit_built',
    study,
    distributionMechanic: job.distributionMechanic || require('../viralMechanics').winningMechanic({
      caption: (job.source && job.source.caption) || (job.study && job.study.hook && job.study.hook.text) || ''
    }),
    templateReuseLog: [],
    decomposition: job.decomposition,
    captionBlueprint: job.captionBlueprint,
    source: job.source,
    variations: [],
    contactSheets: [],
    exportPlan: null,
    drive: null,
    handoffs: [],
    createdAt: cs.nowIso(),
    updatedAt: cs.nowIso(),
    history: [{ status: 'kit_built', at: cs.nowIso() }],
    scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
  };

  const dec = job.decomposition || {};
  const palette = (dec.backgrounds && dec.backgrounds.palette) || ['#1f2937', '#f9fafb', '#f59e0b'];
  fs.writeFileSync(path.join(dir, BACKGROUND_DIR, 'bg-primary-01.png'), layers.encodePngRgb(1080, 1350, layers.renderBackgroundTemplate(palette, 0).data));
  fs.writeFileSync(path.join(dir, BACKGROUND_DIR, 'bg-contrast-02.png'), layers.encodePngRgb(1080, 1350, layers.renderBackgroundTemplate(palette, 1).data));
  fs.writeFileSync(path.join(dir, BACKGROUND_DIR, 'background-reference.json'), JSON.stringify(cs.redactCommando(dec.backgrounds || {}), null, 2));

  const blocks = (dec.words && dec.words.blocks) || [];
  fs.writeFileSync(path.join(dir, WORDS_DIR, 'words-layer-01.png'), layers.encodePngRgb(1080, 1350, layers.renderWordLayer(blocks).data));
  fs.writeFileSync(path.join(dir, WORDS_DIR, 'words-formula-cards.json'), JSON.stringify(cs.redactCommando({ blocks, formulas: (dec.words && dec.words.formulas) || [] }), null, 2));

  if (dec.characters && dec.characters.present) {
    fs.writeFileSync(path.join(dir, CHARACTER_DIR, 'char-owned-standing-01.png'), layers.encodePngRgb(600, 800, layers.renderCharacterTemplate(0).data));
  }
  fs.writeFileSync(path.join(dir, CHARACTER_DIR, 'character-reference.json'), JSON.stringify(cs.redactCommando(dec.characters || { characters: 'none' }), null, 2));

  if (job.sourceBytes && Buffer.isBuffer(job.sourceBytes)) {
    const ext = (job.source && job.source.ext) || 'png';
    fs.writeFileSync(path.join(dir, SOURCE_DIR, 'source.' + ext), job.sourceBytes);
  }
  fs.writeFileSync(path.join(dir, SOURCE_DIR, 'source-record.json'), JSON.stringify(cs.redactCommando({ ...(job.source || {}), referenceOnly: true }), null, 2));

  fs.writeFileSync(path.join(dir, 'format-blueprint.md'), formatBlueprintMd(kit));
  fs.writeFileSync(path.join(dir, 'caption-blueprint.md'), captionBlueprintMd(kit));
  fs.writeFileSync(path.join(dir, slug + ' generation prompt.md'), promptMd(kit));
  writeManifest(valid, kit);
  return store.putKit(valid, { ...kit, localPath: dir, tree: listTree(dir) });
}

function manifestOf(kit) {
  return cs.redactCommando({
    kitId: kit.kitId,
    jobId: kit.jobId,
    formatName: kit.formatName,
    rootFolderName: kit.rootFolderName,
    folders: { background: BACKGROUND_DIR, character: CHARACTER_DIR, words: WORDS_DIR, source: SOURCE_DIR, batch: kit.batchFolderName },
    status: kit.status,
    distributionMechanic: kit.distributionMechanic || null,
    templateReuseLog: kit.templateReuseLog || [],
    variations: (kit.variations || []).map((v) => ({ id: v.id, file: v.file, day: v.day, slot: v.slot, status: v.status })),
    drive: kit.drive || null,
    scope: kit.scope,
    updatedAt: kit.updatedAt,
  });
}

function writeManifest(scope, kit) {
  const dir = store.kitDir(scope, kit.kitId);
  fs.writeFileSync(path.join(dir, 'kit-manifest.json'), JSON.stringify(manifestOf(kit), null, 2));
}

function kitTree(scope, kitId) {
  return listTree(store.kitDir(scope, kitId));
}

module.exports = {
  BACKGROUND_DIR, CHARACTER_DIR, WORDS_DIR, SOURCE_DIR, KIT_FOLDERS,
  slugify, buildKit, writeManifest, manifestOf, kitTree, listTree,
  formatBlueprintMd, captionBlueprintMd,
};
