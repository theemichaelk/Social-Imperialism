const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((Math.floor(date.getSeconds() / 2)) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0xf) << 5) | (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function walkFiles(dir, base = dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name === '.' || ent.name === '..') continue;
    const full = path.join(dir, ent.name);
    const resolved = path.resolve(full);
    if (!resolved.startsWith(path.resolve(base))) continue;
    if (ent.isDirectory()) walkFiles(full, base, out);
    else if (ent.isFile()) out.push(resolved);
  }
  return out;
}

function encodeName(name) {
  return Buffer.from(name.replace(/\\/g, '/'), 'utf8');
}

function buildZipFromDirectory(sourceDir, options = {}) {
  const root = path.resolve(sourceDir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    const err = new Error('Plugin source directory missing');
    err.code = 'MISSING_SOURCE';
    throw err;
  }
  const prefix = options.rootName ? String(options.rootName).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') + '/' : '';
  const files = walkFiles(root);
  const locals = [];
  const centrals = [];
  let offset = 0;
  const { dosTime, dosDate } = dosDateTime();

  for (const file of files) {
    const relPath = path.relative(root, file).replace(/\\/g, '/');
    if (!relPath || relPath.startsWith('..') || path.isAbsolute(relPath)) continue;
    const rel = `${prefix}${relPath}`;
    const data = fs.readFileSync(file);
    const compressed = zlib.deflateRawSync(data);
    const nameBuf = encodeName(rel);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, nameBuf, compressed]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += localFull.length;
  }

  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(centrals.length, 8);
  end.writeUInt16LE(centrals.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralDir, end]);
}

function listZipEntries(zipBuffer) {
  const names = [];
  let i = 0;
  while (i < zipBuffer.length - 4) {
    const sig = zipBuffer.readUInt32LE(i);
    if (sig === 0x02014b50) {
      const nameLen = zipBuffer.readUInt16LE(i + 28);
      const extraLen = zipBuffer.readUInt16LE(i + 30);
      const commentLen = zipBuffer.readUInt16LE(i + 32);
      const name = zipBuffer.slice(i + 46, i + 46 + nameLen).toString('utf8');
      names.push(name);
      i += 46 + nameLen + extraLen + commentLen;
    } else {
      i += 1;
    }
  }
  return names;
}

module.exports = { buildZipFromDirectory, listZipEntries, crc32, walkFiles };
