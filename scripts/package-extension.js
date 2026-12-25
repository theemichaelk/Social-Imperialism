'use strict';
/**
 * Package the companion extension (apps/extension) into a clean zip.
 * Output: extension-packages/social-imperialism-companion-<version>.zip (git-ignored).
 * Validates the manifest (MV3, least privilege, strict CSP, no inline scripts) before packaging.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'apps', 'extension');
const OUT_DIR = path.join(ROOT, 'extension-packages');
const REQUIRED = ['manifest.json', 'popup.html', 'popup.js', 'popup.css', 'content.js', 'background.js', 'README.md', 'icons/icon16.png', 'icons/icon48.png', 'icons/icon128.png'];
const ALLOWED_PERMISSIONS = ['activeTab', 'storage', 'scripting'];

function validateManifest(dir = SRC) {
  const errors = [];
  for (const f of REQUIRED) if (!fs.existsSync(path.join(dir, f))) errors.push('missing ' + f);
  let m = null;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch (_) { errors.push('manifest.json is not valid JSON'); }
  if (m) {
    if (m.manifest_version !== 3) errors.push('manifest_version must be 3');
    const perms = Array.isArray(m.permissions) ? m.permissions : [];
    for (const p of perms) if (!ALLOWED_PERMISSIONS.includes(p)) errors.push('permission not allowed: ' + p);
    for (const p of ['activeTab', 'storage']) if (!perms.includes(p)) errors.push('missing permission ' + p);
    if (m.host_permissions || m.optional_host_permissions) errors.push('host_permissions are not allowed');
    if (m.content_scripts) errors.push('declarative content_scripts are not allowed (use activeTab injection)');
    const csp = m.content_security_policy && m.content_security_policy.extension_pages;
    if (!csp || !/script-src 'self'/.test(csp) || /unsafe-eval|unsafe-inline|https?:/.test(csp)) errors.push('strict extension_pages CSP required');
    if (!m.background || m.background.service_worker !== 'background.js') errors.push('background.service_worker must be background.js');
  }
  const html = fs.existsSync(path.join(dir, 'popup.html')) ? fs.readFileSync(path.join(dir, 'popup.html'), 'utf8') : '';
  if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(html) || /\son[a-z]+\s*=/i.test(html) || /javascript:/i.test(html)) errors.push('popup.html contains inline script or handlers');
  for (const f of ['popup.js', 'content.js', 'background.js']) {
    const js = fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '';
    if (/\beval\s*\(|new\s+Function\s*\(/.test(js)) errors.push(f + ' uses eval or Function');
  }
  return { ok: errors.length === 0, errors, manifest: m };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, base));
    else if (!/\.(zip|map)$/i.test(e.name) && !e.name.startsWith('.')) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

function buildZip(dir, files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const name of files) {
    const data = fs.readFileSync(path.join(dir, name));
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x0021, 12); // fixed date 1980-01-01 for reproducibility
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x0021, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, comp);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function packageExtension(opts = {}) {
  const v = validateManifest(SRC);
  if (!v.ok) throw new Error('Extension validation failed: ' + v.errors.join('; '));
  const files = listFiles(SRC);
  const outDir = opts.outDir || OUT_DIR;
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, 'social-imperialism-companion-' + v.manifest.version + '.zip');
  fs.writeFileSync(out, buildZip(SRC, files));
  return { out, files };
}

if (require.main === module) {
  try {
    if (process.argv.includes('--check')) {
      const v = validateManifest(SRC);
      if (!v.ok) { console.error('Extension check failed: ' + v.errors.join('; ')); process.exit(1); }
      console.log('Extension manifest check OK');
    } else {
      const r = packageExtension();
      console.log('Extension packaged: ' + path.relative(ROOT, r.out).split(path.sep).join('/') + ' (' + r.files.length + ' files)');
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { validateManifest, packageExtension, buildZip, listFiles, REQUIRED };
