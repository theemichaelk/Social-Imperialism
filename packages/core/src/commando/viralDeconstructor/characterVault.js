'use strict';

/**
 * Michael Personal Character Vault (Categorized Viral Template Library companion).
 *
 * Reads data/viral-templates/character-vault.json (deterministic, no timestamps) and answers:
 *   - which approved likeness references and styling mode fit a given viral template
 *   - the whiteboard-only layout rule for the whiteboard marker sketch card
 *   - Michael's permanent uniqueCharacterSceneRule (every post gets a freshly generated,
 *     topic-relevant scene of Michael; vault photos are likeness references only)
 *
 * Read-only. Never returns image bytes, secrets, or local absolute paths.
 */

const fs = require('fs');
const path = require('path');

const VAULT_REL = 'data/viral-templates/character-vault.json';
const TEMPLATE_ALIASES = Object.freeze({ 'facebook-puzzle': 'high-engagement-puzzle-card' });
const WHITEBOARD_TEMPLATE_ID = 'startup-whiteboard-sketch-lead-magnet-card';

let cache = { file: null, mtimeMs: -1, size: -1, data: null };

function repoRoot() { return path.resolve(__dirname, '../../../../..'); }

function vaultPath() {
  const override = process.env.SI_CHARACTER_VAULT_PATH && process.env.SI_CHARACTER_VAULT_PATH.trim();
  return override ? path.resolve(override) : path.join(repoRoot(), VAULT_REL);
}

function loadVault() {
  const file = vaultPath();
  let st;
  try { st = fs.statSync(file); } catch (_) { return null; }
  if (cache.file === file && cache.mtimeMs === st.mtimeMs && cache.size === st.size && cache.data) return cache.data;
  let data = null;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { data = null; }
  if (!data || typeof data !== 'object' || !Array.isArray(data.files) || !Array.isArray(data.poseToTemplateMapping)) return null;
  cache = { file, mtimeMs: st.mtimeMs, size: st.size, data };
  return data;
}

function safeTemplateId(raw) {
  const s = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(s)) return null;
  return TEMPLATE_ALIASES[s] || s;
}

function fileIndex(vault) {
  const byPath = new Map();
  for (const f of vault.files) if (f && typeof f.path === 'string') byPath.set(f.path, f);
  return byPath;
}

function publicFile(f) {
  return { file: f.file, folder: f.folder, path: f.path, kind: f.kind };
}

function folderFiles(vault, folder) {
  return vault.files.filter((f) => f && f.folder === folder).map(publicFile);
}

/** Pick 2-3 likeness references deterministically, preferring the template's mapped poses. */
function pickLikenessReferences(vault, mapping, count = 3) {
  const idx = fileIndex(vault);
  const picked = [];
  const seen = new Set();
  const push = (p) => {
    const f = idx.get(p);
    if (f && !seen.has(p)) { seen.add(p); picked.push(publicFile(f)); }
  };
  if (mapping) {
    for (const a of mapping.alternatePoses || []) if (a && a.path) push(a.path);
    for (const f of folderFiles(vault, mapping.poseFolder)) push(f.path);
  }
  for (const f of vault.files) if (f && f.kind === 'original') push(f.path);
  const n = Math.min(3, Math.max(2, Number(count) || 3));
  return picked.slice(0, n);
}

function sceneDirective(vault, mapping, topic) {
  const rule = vault.uniqueCharacterSceneRule || {};
  const cleanTopic = String(topic == null ? '' : topic).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 240);
  const refs = pickLikenessReferences(vault, mapping, 3);
  const lines = [
    rule.how || rule.rule || 'Generate a unique scene of Michael relevant to the topic.',
    'Likeness references (face only, never pasted as-is): ' + refs.map((r) => r.path).join('; ') + '.',
  ];
  if (cleanTopic) lines.push('Scene must be 100% relevant to: ' + cleanTopic + '.');
  if (mapping) lines.push('Styling mode for this format: ' + mapping.stylingMode + '.');
  if (mapping && mapping.templateId === WHITEBOARD_TEMPLATE_ID) {
    lines.push((vault.whiteboardRule && vault.whiteboardRule.rule) || 'Render only the framed whiteboard.');
  }
  return {
    rule: rule.rule || null,
    topic: cleanTopic || null,
    likenessReferences: refs,
    vary: Array.isArray(rule.vary) ? rule.vary : ['outfit', 'location', 'background'],
    neverRepeatRawStaticPhoto: true,
    promptDirective: lines.join(' '),
  };
}

function getCharacterVaultSummary() {
  const vault = loadVault();
  if (!vault) return { ok: false, present: false, error: 'Character vault data is not available.' };
  return {
    ok: true,
    present: true,
    schema: vault.schema,
    owner: vault.owner,
    driveHub: vault.drive && vault.drive.hub ? { folderId: vault.drive.hub.folderId, link: vault.drive.hub.link, name: vault.drive.hub.name } : null,
    counts: vault.counts,
    folderCounts: vault.folderCounts,
    files: vault.files.map(publicFile),
    styledAssets: vault.styledAssets,
    logoSafety: vault.logoSafety,
    whiteboardRule: vault.whiteboardRule,
    uniqueCharacterSceneRule: vault.uniqueCharacterSceneRule,
    mappedTemplates: vault.poseToTemplateMapping.map((m) => m.templateId),
  };
}

/** Recommended pose / styling / likeness references for one viral template. */
function getCharacterForTemplate(templateId, opts = {}) {
  const vault = loadVault();
  if (!vault) return { ok: false, present: false, error: 'Character vault data is not available.' };
  const id = safeTemplateId(templateId);
  if (!id) return { ok: false, status: 400, error: 'Invalid template id.' };
  const mapping = vault.poseToTemplateMapping.find((m) => m.templateId === id || m.sourceSlug === id) || null;
  if (!mapping) return { ok: false, status: 404, error: 'No character mapping for this template.', templateId: id };
  const idx = fileIndex(vault);
  const alternates = (mapping.alternatePoses || []).map((a) => {
    const f = idx.get(a.path);
    return { file: a.file, path: a.path, folder: f ? f.folder : null, kind: f ? f.kind : null, approved: Boolean(f), ...(a.note ? { note: a.note } : {}) };
  });
  const out = {
    ok: true,
    templateId: mapping.templateId,
    formatName: mapping.formatName,
    category: mapping.category,
    driveKitUrl: mapping.driveKitUrl,
    poseFolder: mapping.poseFolder,
    poseFolderFiles: folderFiles(vault, mapping.poseFolder),
    stylingMode: mapping.stylingMode,
    alternatePoses: alternates,
    scene: sceneDirective(vault, mapping, opts.topic),
    uniqueCharacterSceneRule: vault.uniqueCharacterSceneRule,
  };
  if (mapping.layoutRule || mapping.templateId === WHITEBOARD_TEMPLATE_ID) out.layoutRule = mapping.layoutRule || (vault.whiteboardRule && vault.whiteboardRule.rule) || null;
  if (mapping.templateId === WHITEBOARD_TEMPLATE_ID) out.whiteboardRule = vault.whiteboardRule;
  return out;
}

function listCharacterMappings() {
  const vault = loadVault();
  if (!vault) return { ok: false, present: false, error: 'Character vault data is not available.' };
  return {
    ok: true,
    total: vault.poseToTemplateMapping.length,
    mappings: vault.poseToTemplateMapping.map((m) => ({
      templateId: m.templateId,
      formatName: m.formatName,
      category: m.category,
      poseFolder: m.poseFolder,
      stylingMode: m.stylingMode,
      alternatePoses: (m.alternatePoses || []).map((a) => a.path),
    })),
    uniqueCharacterSceneRule: vault.uniqueCharacterSceneRule,
  };
}

/** Integrity report used by sync checks and tests. */
function validateCharacterVault(templateIds, opts = {}) {
  const vault = loadVault();
  const problems = [];
  if (!vault) return { ok: false, problems: ['vault missing or unreadable'] };
  const idx = fileIndex(vault);
  const originals = vault.files.filter((f) => f.kind === 'original').length;
  const styled = vault.files.filter((f) => f.kind === 'auto-styled').length;
  if (vault.files.length !== 24) problems.push('expected 24 approved files, found ' + vault.files.length);
  if (originals !== 17 || styled !== 7) problems.push('expected 17 originals + 7 auto-styled, found ' + originals + ' + ' + styled);
  const names = new Set(vault.files.map((f) => f.file));
  if (names.size !== vault.files.length) problems.push('duplicate file names');
  for (const f of vault.files) if (/^\/|^[a-z]:/i.test(String(f.path))) problems.push('absolute path stored: ' + f.file);
  const mapped = new Set();
  for (const m of vault.poseToTemplateMapping) {
    if (mapped.has(m.templateId)) problems.push('duplicate mapping ' + m.templateId);
    mapped.add(m.templateId);
    for (const a of m.alternatePoses || []) if (!idx.has(a.path)) problems.push('mapping ' + m.templateId + ' references unapproved file ' + a.file);
  }
  if (Array.isArray(templateIds)) {
    // Built-in templates must each have a mapping; user/kit templates added later may not.
    const required = Array.isArray(opts.requiredIds) ? opts.requiredIds : templateIds;
    for (const id of required) if (!mapped.has(id)) problems.push('template without character mapping: ' + id);
    for (const id of mapped) if (!templateIds.includes(id)) problems.push('mapping for unknown template: ' + id);
  }
  if (vault.poseToTemplateMapping.length !== 30) problems.push('expected 30 format mappings, found ' + vault.poseToTemplateMapping.length);
  if (!vault.drive || !vault.drive.hub || vault.drive.hub.folderId !== '1E01S_mhFDn1FP8mfXca2xLCoImHfmLtp') problems.push('drive hub id mismatch');
  if (!vault.uniqueCharacterSceneRule || !vault.uniqueCharacterSceneRule.rule) problems.push('uniqueCharacterSceneRule missing');
  if (!vault.whiteboardRule || vault.whiteboardRule.ctaPlacement !== 'caption-only') problems.push('whiteboard rule missing');
  return { ok: problems.length === 0, problems, files: vault.files.length, mappings: vault.poseToTemplateMapping.length };
}

module.exports = {
  VAULT_REL,
  WHITEBOARD_TEMPLATE_ID,
  vaultPath,
  loadVault,
  safeTemplateId,
  getCharacterVaultSummary,
  getCharacterForTemplate,
  listCharacterMappings,
  validateCharacterVault,
};
