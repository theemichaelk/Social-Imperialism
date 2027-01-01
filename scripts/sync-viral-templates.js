'use strict';
/**
 * Categorized Viral Template Library sync (Social Imperialism).
 *
 * Deterministically maintains data/viral-templates/registry.json:
 *   - restores any missing built-in verified format kit from BUILTIN_TEMPLATES
 *   - ingests kit folders under data/viral-templates/kits/<slug>/ (kit-manifest.json)
 *   - attaches example images dropped under data/viral-templates/examples/<templateId>/
 *     (optional "<name>.categories.json" sidecar: { "categories": [...] , "gold": true })
 *   - sorts templates, categories, examples and object keys; writes no timestamps
 *   - then runs scripts/sync-thee-michael.js so THEE_MICHAEL knows every live template
 *
 * Usage:
 *   node scripts/sync-viral-templates.js            write mode
 *   node scripts/sync-viral-templates.js --check    exit 1 on drift (also checks THEE_MICHAEL)
 *   node scripts/sync-viral-templates.js --staged   write mode + git add changed outputs
 *   node scripts/sync-viral-templates.js --no-thee-michael
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
// Optional isolated data root (tests): SI_VIRAL_TEMPLATE_DATA_ROOT points at a directory laid out like the repo root.
const DATA_ROOT = process.env.SI_VIRAL_TEMPLATE_DATA_ROOT && process.env.SI_VIRAL_TEMPLATE_DATA_ROOT.trim() ? path.resolve(process.env.SI_VIRAL_TEMPLATE_DATA_ROOT.trim()) : ROOT;
const DATA_REL = 'data/viral-templates';
const REGISTRY_REL = DATA_REL + '/registry.json';
const FIRST_CLASS = ['seo', 'geo', 'aeo', 'ai', 'news', 'puzzles', 'quotes', 'lead-magnet', 'sports', 'startups', 'faith', 'business', 'humor', 'lifestyle'];
const IMAGE_RE = /\.(png|jpe?g|webp)$/i;

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const STAGED = args.includes('--staged');
const SKIP_TM = args.includes('--no-thee-michael');

function normalizeCategory(raw) {
  let s = String(raw == null ? '' : raw).normalize('NFKC').trim().toLowerCase();
  s = s.replace(/&/g, ' and ').replace(/[\s_./\\]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 40);
}
function slugify(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}
function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortDeep(v[k]);
    return out;
  }
  return v;
}
function stable(obj) { return JSON.stringify(sortDeep(obj), null, 2) + '\n'; }
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}
function uniqSorted(arr) { return [...new Set((arr || []).map(normalizeCategory).filter(Boolean))].sort(); }

function loadBuiltins() {
  const lib = require(path.join(ROOT, 'packages/core/src/commando/viralDeconstructor/templateLibrary'));
  return lib.BUILTIN_TEMPLATES || [];
}

function exampleFromFile(templateId, fileName, sidecar) {
  const base = fileName.replace(/\.[^.]+$/, '');
  const meta = sidecar && typeof sidecar === 'object' ? sidecar : {};
  return {
    exampleId: templateId + '--' + slugify(base),
    file: 'examples/' + templateId + '/' + fileName,
    originalFileName: typeof meta.originalFileName === 'string' ? meta.originalFileName : fileName,
    categories: uniqSorted(meta.categories),
    gold: meta.gold === true,
    source: 'library-folder',
  };
}

function scanExamples(dataDir, templateId) {
  const dir = path.join(dataDir, 'examples', templateId);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => IMAGE_RE.test(n)).sort(); } catch (_) { return []; }
  return names.map((n) => {
    const sidecar = readJson(path.join(dir, n.replace(/\.[^.]+$/, '') + '.categories.json'));
    return exampleFromFile(templateId, n, sidecar);
  });
}

function ingestKitFolders(dataDir) {
  const kitsDir = path.join(dataDir, 'kits');
  let dirs = [];
  try { dirs = fs.readdirSync(kitsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch (_) { return []; }
  const out = [];
  for (const d of dirs) {
    const manifest = readJson(path.join(kitsDir, d, 'kit-manifest.json'));
    if (!manifest || typeof manifest !== 'object') continue;
    const id = slugify(manifest.kit_id || manifest.templateId || d);
    if (!id) continue;
    const driveId = manifest.drive && (manifest.drive.root_folder_id || manifest.drive.folderId) ? String(manifest.drive.root_folder_id || manifest.drive.folderId) : null;
    const layers = manifest.layers && typeof manifest.layers === 'object' ? manifest.layers : null;
    out.push({
      templateId: id,
      formatName: String(manifest.format_name || manifest.formatName || d).slice(0, 160),
      categories: uniqSorted(manifest.categories),
      keywords: uniqSorted(manifest.keywords),
      niches: uniqSorted(manifest.niches),
      drive: driveId ? { folderId: driveId, folderName: (manifest.drive && manifest.drive.folderName) || null, link: 'https://drive.google.com/drive/folders/' + driveId } : null,
      layers: layers || {
        words: { folder: 'Words', summary: '', formulas: [] },
        background: { folder: 'Background ', summary: '', templates: [] },
        character: { folder: 'Character ', summary: '', templates: [] },
      },
      captionBlueprint: manifest.captionBlueprint && typeof manifest.captionBlueprint === 'object' ? manifest.captionBlueprint : { formulas: [] },
      goldExample: typeof manifest.goldExample === 'string' ? manifest.goldExample : null,
      builtIn: false,
      source: 'kit-folder',
      examples: [],
    });
  }
  return out;
}

function buildRegistry(root = ROOT) {
  const dataDir = path.join(root, DATA_REL);
  const current = readJson(path.join(root, REGISTRY_REL)) || { templates: [] };
  const byId = new Map();
  for (const t of Array.isArray(current.templates) ? current.templates : []) {
    if (t && typeof t.templateId === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(t.templateId)) byId.set(t.templateId, { ...t });
  }
  // Built-ins are authoritative for verified kit metadata; keep any extra examples already registered.
  for (const seed of loadBuiltins()) {
    const prev = byId.get(seed.templateId);
    const merged = JSON.parse(JSON.stringify(seed));
    if (prev && Array.isArray(prev.examples)) {
      const known = new Set(merged.examples.map((e) => e.exampleId));
      for (const e of prev.examples) if (e && e.exampleId && !known.has(e.exampleId) && e.source !== 'verified-kit') merged.examples.push(e);
    }
    byId.set(seed.templateId, merged);
  }
  const kitFolders = ingestKitFolders(dataDir);
  const kitIds = new Set(kitFolders.map((k) => k.templateId));
  for (const [id, t] of [...byId.entries()]) if (t && t.source === 'kit-folder' && !kitIds.has(id)) byId.delete(id);
  for (const kit of kitFolders) {
    const prev = byId.get(kit.templateId);
    if (prev && prev.builtIn) {
      if (kit.categories.length) prev.categories = uniqSorted([...(prev.categories || []), ...kit.categories]);
      if (!prev.drive && kit.drive) prev.drive = kit.drive;
    } else {
      byId.set(kit.templateId, { ...(prev || {}), ...kit, examples: (prev && prev.examples) || [] });
    }
  }
  // Attach example images present on disk.
  let exampleDirs = [];
  try { exampleDirs = fs.readdirSync(path.join(dataDir, 'examples'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch (_) { /* none */ }
  for (const id of exampleDirs) {
    const t = byId.get(id);
    if (!t) continue;
    const found = scanExamples(dataDir, id);
    const examples = Array.isArray(t.examples) ? [...t.examples] : [];
    for (const e of found) {
      const i = examples.findIndex((x) => x && x.file === e.file);
      if (i < 0) examples.push({ ...e, categories: e.categories.length ? e.categories : uniqSorted(t.categories) });
      else if (examples[i].source === 'verified-kit') {
        // Verified-kit metadata (gold flag, original file name, categories) stays authoritative.
        if (!examples[i].categories.length && e.categories.length) examples[i] = { ...examples[i], categories: e.categories };
      } else if (e.source === 'library-folder' || examples[i].source === 'library-folder') examples[i] = { ...examples[i], ...e, categories: e.categories.length ? e.categories : examples[i].categories };
    }
    // Drop registered library-folder examples whose file disappeared; keep verified-kit entries only if present.
    t.examples = examples.filter((e) => {
      if (!e || !e.file) return false;
      if (e.source === 'library-folder') return fs.existsSync(path.join(dataDir, e.file));
      return true;
    });
  }
  const templates = [...byId.values()].map((t) => {
    const examples = (Array.isArray(t.examples) ? t.examples : []).map((e) => ({ ...e, categories: uniqSorted(e.categories) }));
    const seen = new Set();
    const dedup = examples.filter((e) => { const k = e.exampleId || e.file; if (seen.has(k)) return false; seen.add(k); return true; });
    dedup.sort((a, b) => String(a.exampleId).localeCompare(String(b.exampleId)));
    return { ...t, categories: uniqSorted(t.categories), examples: dedup };
  }).sort((a, b) => a.templateId.localeCompare(b.templateId));
  const categories = uniqSorted([...FIRST_CLASS, ...templates.flatMap((t) => t.categories), ...templates.flatMap((t) => t.examples.flatMap((e) => e.categories || []))]);
  return { schema: 'viral-template-registry/v1', categories, templates };
}

function runTheeMichael() {
  const tmArgs = [path.join(ROOT, 'scripts/sync-thee-michael.js')];
  if (CHECK) tmArgs.push('--check');
  if (STAGED) tmArgs.push('--staged');
  const r = spawnSync(process.execPath, tmArgs, { cwd: ROOT, encoding: 'utf8' });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return r.status == null ? 1 : r.status;
}

function main() {
  const next = stable(buildRegistry(DATA_ROOT));
  const file = path.join(DATA_ROOT, REGISTRY_REL);
  let cur = null;
  try { cur = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch (_) { cur = null; }
  const drift = cur !== next;
  const reg = JSON.parse(next);
  let summary = 'templates=' + reg.templates.length + ' categories=' + reg.categories.length + ' examples=' + reg.templates.reduce((n, t) => n + t.examples.length, 0);
  // Michael Personal Character Vault: read-only integrity check (approved files, 30-format pose mapping, scene rule).
  let vaultProblem = null;
  try {
    const vault = require(path.join(ROOT, 'packages/core/src/commando/viralDeconstructor/characterVault'));
    const vaultFile = path.join(DATA_ROOT, 'data/viral-templates/character-vault.json');
    if (DATA_ROOT === ROOT || fs.existsSync(vaultFile)) {
      const prevOverride = process.env.SI_CHARACTER_VAULT_PATH;
      if (DATA_ROOT !== ROOT) process.env.SI_CHARACTER_VAULT_PATH = vaultFile;
      const ids = reg.templates.map((t) => t.templateId);
      const v = vault.validateCharacterVault(ids, { requiredIds: reg.templates.filter((t) => t.builtIn).map((t) => t.templateId) });
      if (prevOverride === undefined) delete process.env.SI_CHARACTER_VAULT_PATH; else process.env.SI_CHARACTER_VAULT_PATH = prevOverride;
      if (!v.ok) vaultProblem = v.problems.join('; ');
      else summary += ' characterVaultFiles=' + v.files + ' characterMappings=' + v.mappings;
    }
  } catch (e) { vaultProblem = 'character vault check failed: ' + (e && e.message); }
  let code = 0;
  if (vaultProblem) { console.error('Character vault check FAILED: ' + vaultProblem); code = 1; }
  if (CHECK) {
    if (drift) { console.error('Viral template registry drift: ' + REGISTRY_REL + ' (run: node scripts/sync-viral-templates.js)'); code = 1; }
    else console.log('Viral template registry check OK (' + summary + ')');
  } else if (drift) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, next);
    console.log('Viral template registry wrote ' + REGISTRY_REL + ' (' + summary + ')');
    if (STAGED) spawnSync('git', ['add', '--', REGISTRY_REL], { cwd: ROOT });
  } else {
    console.log('Viral template registry already in sync (' + summary + ')');
  }
  if (!SKIP_TM) {
    const tm = runTheeMichael();
    if (tm !== 0) code = tm;
  }
  process.exit(code);
}

if (require.main === module) main();

module.exports = { buildRegistry, stable, REGISTRY_REL };
