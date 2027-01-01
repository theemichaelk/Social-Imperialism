'use strict';

/**
 * Viral Format Deconstructor — Google Drive BYO kit export.
 * Builds an export plan (no writes) -> pending_approval. Executes only when approved === true
 * (strict boolean) else 428. Folders are created and addressed by ID; names keep trailing spaces
 * ("Background ", "Character "). After upload the folder is re-listed to verify names/counts.
 * Idempotent: re-export reuses the stored kit folder id. Without a Drive connection the local
 * kit is kept and { status: 'drive_not_connected' } is returned with a local zip fallback.
 *
 * Existing BYO adapter: apps/api/src/storage/adapters/googleDrive.js normalizes path segments
 * with trim(), which would drop the trailing spaces, and addresses by path. So this exporter
 * uses an ID-addressed Drive v3 client with the same credentials source rules; credentials are
 * read from the campaign vault (AES-256-GCM) first, then the org BYO storage hub Google Drive
 * connection, and are never returned.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const cs = require('../commandoStore');
const store = require('./deconstructorStore');
const kitBuilder = require('./kitBuilder');

const { createHttpError } = cs;
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

function mimeFor(name) {
  const n = name.toLowerCase();
  if (n.endsWith('.png')) return 'image/png';
  if (n.endsWith('.jpg') || n.endsWith('.jpeg')) return 'image/jpeg';
  if (n.endsWith('.md')) return 'text/markdown';
  if (n.endsWith('.json')) return 'application/json';
  if (n.endsWith('.webp')) return 'image/webp';
  if (n.endsWith('.heic')) return 'image/heic';
  return 'application/octet-stream';
}

function walkKit(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push({ path: r, name: e.name, type: 'folder', children: walkKit(path.join(dir, e.name), r) });
    else out.push({ path: r, name: e.name, type: 'file', sizeBytes: fs.statSync(path.join(dir, e.name)).size, mimeType: mimeFor(e.name) });
  }
  return out;
}
function countFiles(nodes) {
  let n = 0;
  for (const x of nodes) n += x.type === 'file' ? 1 : countFiles(x.children || []);
  return n;
}

function buildExportPlan(scope, kitId, opts = {}) {
  const valid = cs.scopeOf(scope);
  const kit = store.getKit(valid, kitId);
  const dir = store.kitDir(valid, kit.kitId);
  const tree = walkKit(dir);
  const plan = cs.redactCommando({
    planId: cs.newId('dxplan'),
    kitId: kit.kitId,
    status: 'pending_approval',
    requiresApproval: true,
    approvalRule: 'approved === true (strict boolean)',
    targetParentId: opts.parentFolderId ? String(opts.parentFolderId).slice(0, 128) : (kit.drive && kit.drive.parentId) || 'root',
    targetParentNote: 'Kit folder is created as a sibling of the reference puzzle folder by default (My Drive root) unless a parent folder id is configured',
    rootFolder: { name: kit.rootFolderName, existingId: (kit.drive && kit.drive.folderId) || null },
    addressBy: 'id',
    tree,
    fileCount: countFiles(tree),
    writes: false,
    createdAt: cs.nowIso(),
  });
  kit.exportPlan = plan;
  if (!['exported', 'handed_off'].includes(kit.status)) kit.status = 'export_pending_approval';
  store.putKit(valid, kit);
  return plan;
}

// ------------------------------------------------------------ zip (deflate) fallback
function dosDateTime(d = new Date()) {
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
  const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, date };
}
function zipDirectory(rootDir, rootName) {
  const files = [];
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel + '/' + e.name;
      if (e.isDirectory()) { files.push({ name: r + '/', dir: true }); walk(path.join(dir, e.name), r); }
      else files.push({ name: r, full: path.join(dir, e.name) });
    }
  };
  files.push({ name: rootName + '/', dir: true });
  walk(rootDir, rootName);
  const locals = [];
  const centrals = [];
  let offset = 0;
  const { time, date } = dosDateTime();
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const data = f.dir ? Buffer.alloc(0) : fs.readFileSync(f.full);
    const comp = f.dir ? Buffer.alloc(0) : zlib.deflateRawSync(data);
    const crc = f.dir ? 0 : kitBuilderCrc(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    const local = Buffer.concat([lh, nameBuf, comp]);
    locals.push(local);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([ch, nameBuf]));
    offset += local.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
function kitBuilderCrc(buf) { return require('./layerDecomposer').crc32(buf); }

function exportZip(scope, kitId) {
  const valid = cs.scopeOf(scope);
  const kit = store.getKit(valid, kitId);
  const dir = store.kitDir(valid, kit.kitId);
  const zip = zipDirectory(dir, kitBuilder.slugify(kit.rootFolderName));
  const zipPath = path.join(store.scopeDir(valid), kit.kitId + '.zip');
  fs.writeFileSync(zipPath, zip);
  return { status: 'zip_ready', kitId: kit.kitId, zipPath, sizeBytes: zip.length, fileName: kitBuilder.slugify(kit.rootFolderName) + '.zip' };
}

// ------------------------------------------------------------ Drive client (ID addressed)
function q(v) { return String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }

function createDriveClient(creds, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  let token = String(creds.accessToken || '');
  async function refresh() {
    if (!creds.refreshToken || !creds.clientId || !creds.clientSecret) return false;
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: creds.clientId, client_secret: creds.clientSecret, refresh_token: creds.refreshToken, grant_type: 'refresh_token' }).toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) return false;
    token = data.access_token;
    return true;
  }
  async function call(url, init = {}) {
    const run = () => fetchImpl(url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + token } });
    let res = await run();
    if (res.status === 401 && (await refresh())) res = await run();
    if (!res.ok) throw createHttpError(502, 'DRIVE_REQUEST_FAILED', 'Google Drive request failed with status ' + res.status);
    return res;
  }
  return {
    kind: 'google_drive_byo',
    async findFolder(parentId, name) {
      const query = "'" + q(parentId) + "' in parents and name = '" + q(name) + "' and trashed = false and mimeType = '" + FOLDER_MIME + "'";
      const res = await call(DRIVE_FILES_URL + '?' + new URLSearchParams({ q: query, fields: 'files(id,name)', pageSize: '10', spaces: 'drive' }).toString());
      const data = await res.json();
      const hit = (data.files || []).find((f) => f.name === name);
      return hit ? hit.id : null;
    },
    async createFolder(parentId, name) {
      const res = await call(DRIVE_FILES_URL + '?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }) });
      return (await res.json()).id;
    },
    async listChildren(folderId) {
      const out = [];
      let pageToken = '';
      do {
        const params = new URLSearchParams({ q: "'" + q(folderId) + "' in parents and trashed = false", fields: 'nextPageToken,files(id,name,mimeType,size)', pageSize: '1000', spaces: 'drive' });
        if (pageToken) params.set('pageToken', pageToken);
        const data = await (await call(DRIVE_FILES_URL + '?' + params.toString())).json();
        out.push(...(data.files || []));
        pageToken = data.nextPageToken || '';
      } while (pageToken);
      return out;
    },
    async uploadFile(parentId, name, buffer, mimeType, existingId) {
      const boundary = 'si_kit_' + Math.random().toString(16).slice(2);
      const meta = existingId ? { name } : { name, parents: [parentId] };
      const body = Buffer.concat([
        Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: ' + mimeType + '\r\n\r\n'),
        buffer,
        Buffer.from('\r\n--' + boundary + '--'),
      ]);
      const url = DRIVE_UPLOAD_URL + (existingId ? '/' + encodeURIComponent(existingId) : '') + '?uploadType=multipart&fields=id,name';
      const res = await call(url, { method: existingId ? 'PATCH' : 'POST', headers: { 'content-type': 'multipart/related; boundary=' + boundary }, body });
      return (await res.json()).id;
    },
  };
}

/** Open a Drive vault entry. Storage keys such as google_drive are not social platforms, so fall back to decrypting the sealed entry directly. */
function openDriveVaultEntry(vault, store, scope, key, entry) {
  try {
    const creds = vault.openVaultCredentials(store, scope, key);
    if (creds) return creds;
  } catch (_) { /* unknown platform key; decrypt below */ }
  if (!entry || typeof entry.sealed !== 'string' || !entry.sealed) return null;
  try {
    const crypto = require(path.resolve(__dirname, '../../../../../apps/api/src/storage/crypto.js'));
    const opened = crypto.open(entry.sealed);
    return opened && opened.value ? opened.value : null;
  } catch (_) { return null; }
}

/** Resolve Drive credentials: campaign vault first, then org BYO storage hub. Never returns secrets to callers. */
async function resolveDriveAdapter(scope, runtime = {}) {
  if (runtime.driveAdapter) return runtime.driveAdapter;
  if (runtime.driveAdapter === null) return null;
  const valid = cs.scopeOf(scope);
  if (runtime.store) {
    try {
      const vault = require('../../oauthIntelligence/campaignVault');
      // readRawVault returns the serialized ciphertext JSON string, not a parsed object.
      let parsed = null;
      try { parsed = JSON.parse(vault.readRawVault(runtime.store, valid) || 'null'); } catch (_) { parsed = null; }
      const entries = (parsed && parsed.entries && typeof parsed.entries === 'object') ? parsed.entries : {};
      for (const key of Object.keys(entries)) {
        if (!/drive/i.test(key)) continue;
        const creds = openDriveVaultEntry(vault, runtime.store, valid, key, entries[key]);
        if (creds && (creds.accessToken || creds.access_token || creds.refreshToken || creds.refresh_token)) {
          return createDriveClient({ accessToken: creds.accessToken || creds.access_token, refreshToken: creds.refreshToken || creds.refresh_token, clientId: creds.clientId || creds.client_id, clientSecret: creds.clientSecret || creds.client_secret }, runtime.driveDeps || {});
        }
      }
    } catch (_) { /* vault unavailable */ }
  }
  // The BYO storage hub needs a database; without DATABASE_URL there is no hub connection.
  if (!process.env.DATABASE_URL) return null;
  try {
    const hub = require(path.resolve(__dirname, '../../../../../apps/api/src/storageHub'));
    const record = await hub.readHub(valid.organizationId);
    const conns = (record && record.connections) || [];
    const conn = conns.find((c) => c && c.provider === 'google_drive' && c.id === record.defaultId) || conns.find((c) => c && c.provider === 'google_drive');
    if (conn) {
      const saved = await hub.withSaved(valid.organizationId, conn.id);
      const creds = (saved && saved.creds) || {};
      if (creds.accessToken || creds.refreshToken) return createDriveClient(creds, runtime.driveDeps || {});
    }
  } catch (_) { /* BYO hub unavailable (e.g. no database) */ }
  return null;
}

async function ensureFolder(adapter, parentId, name, knownId) {
  if (knownId) return knownId;
  if (typeof adapter.findFolder === 'function') {
    const found = await adapter.findFolder(parentId, name);
    if (found) return found;
  } else {
    const kids = await adapter.listChildren(parentId);
    const hit = kids.find((k) => k.name === name && (k.mimeType === FOLDER_MIME || k.type === 'folder'));
    if (hit) return hit.id;
  }
  return adapter.createFolder(parentId, name);
}

async function uploadTree(adapter, localDir, folderId, nodes, ids, relBase = '') {
  const existing = await adapter.listChildren(folderId);
  for (const node of nodes) {
    const rel = relBase ? relBase + '/' + node.name : node.name;
    if (node.type === 'folder') {
      const known = ids.folders[rel];
      const hit = existing.find((k) => k.name === node.name && (k.mimeType === FOLDER_MIME || k.type === 'folder'));
      const id = known || (hit ? hit.id : await adapter.createFolder(folderId, node.name));
      ids.folders[rel] = id;
      await uploadTree(adapter, path.join(localDir, node.name), id, node.children || [], ids, rel);
    } else {
      const hit = existing.find((k) => k.name === node.name && !(k.mimeType === FOLDER_MIME || k.type === 'folder'));
      const buf = fs.readFileSync(path.join(localDir, node.name));
      const id = await adapter.uploadFile(folderId, node.name, buf, node.mimeType, hit ? hit.id : undefined);
      ids.files[rel] = id;
    }
  }
}

async function verifyTree(adapter, folderId, nodes) {
  const children = await adapter.listChildren(folderId);
  const missing = [];
  let verifiedFiles = 0;
  for (const node of nodes) {
    const hit = children.find((c) => c.name === node.name);
    if (!hit) { missing.push(node.path); continue; }
    if (node.type === 'folder') {
      const sub = await verifyTree(adapter, hit.id, node.children || []);
      verifiedFiles += sub.verifiedFiles;
      missing.push(...sub.missing);
    } else verifiedFiles++;
  }
  return { verifiedFiles, missing };
}

async function executeExport(scope, kitId, body = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  if (body.approved !== true) {
    throw createHttpError(428, 'APPROVAL_REQUIRED', 'Drive export requires approved: true (strict boolean)', { requiresApproval: true });
  }
  const kit = store.getKit(valid, kitId);
  const dir = store.kitDir(valid, kit.kitId);
  const adapter = await resolveDriveAdapter(valid, runtime);
  if (!adapter) {
    const zip = exportZip(valid, kit.kitId);
    store.recordDiagnostic(valid, 'driveStatus', { connected: false, kitId: kit.kitId });
    return {
      ok: true,
      status: 'drive_not_connected',
      kitId: kit.kitId,
      connectHint: 'Connect Google Drive in Settings -> Storage (BYO storage) or store Drive credentials in the campaign vault, then export again.',
      localKitPath: dir,
      zip: { fileName: zip.fileName, sizeBytes: zip.sizeBytes },
    };
  }
  const parentId = body.parentFolderId ? String(body.parentFolderId).slice(0, 128) : ((kit.exportPlan && kit.exportPlan.targetParentId) || 'root');
  const ids = { folders: (kit.drive && kit.drive.folders) || {}, files: (kit.drive && kit.drive.files) || {} };
  const rootId = await ensureFolder(adapter, parentId, kit.rootFolderName, kit.drive && kit.drive.folderId);
  kitBuilder.writeManifest(valid, kit);
  const tree = walkKit(dir);
  await uploadTree(adapter, dir, rootId, tree, ids);
  const verification = await verifyTree(adapter, rootId, tree);
  const children = await adapter.listChildren(rootId);
  const ok = verification.missing.length === 0;
  kit.drive = {
    folderId: rootId,
    parentId,
    folders: ids.folders,
    files: ids.files,
    link: 'https://drive.google.com/drive/folders/' + rootId,
    verified: ok,
    verifiedFiles: verification.verifiedFiles,
    expectedFiles: countFiles(tree),
    rootChildren: children.map((c) => c.name),
    exportedAt: cs.nowIso(),
  };
  kit.status = ok ? 'exported' : kit.status;
  kit.updatedAt = cs.nowIso();
  const saved = store.putKit(valid, kit);
  kitBuilder.writeManifest(valid, saved);
  store.recordDiagnostic(valid, 'exportVerification', { kitId: kit.kitId, verified: ok, verifiedFiles: verification.verifiedFiles, missing: verification.missing });
  store.recordDiagnostic(valid, 'driveStatus', { connected: true, kitId: kit.kitId });
  return cs.redactCommando({ ok, status: ok ? 'exported' : 'verification_failed', kitId: kit.kitId, drive: kit.drive, missing: verification.missing });
}

module.exports = { buildExportPlan, executeExport, exportZip, zipDirectory, createDriveClient, resolveDriveAdapter, walkKit, countFiles };
