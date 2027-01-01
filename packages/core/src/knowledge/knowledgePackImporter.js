'use strict';

/**
 * Knowledge Pack Import (.xlsx / .docx / .csv) — dry-run diff + admin approval.
 *
 * - Accepts only .xlsx, .docx and .csv, size-limited (default 5 MB).
 * - Parses ZIP containers server-side with Node zlib only; never executes macros
 *   (macro parts are detected and rejected), never resolves external entities.
 * - Produces a proposed diff against the canonical knowledge packs.
 * - Proposals are stored per tenant/project and applied only after explicit admin approval.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const knowledge = require('./videoEngineeringKnowledge');

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 40 * 1024 * 1024;
const MAX_ENTRIES = 500;
const ALLOWED_EXTENSIONS = Object.freeze(['.xlsx', '.docx', '.csv']);

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

// ---------------------------------------------------------------------------
// ZIP reader (central directory based, bounded)
// ---------------------------------------------------------------------------

function readZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw httpError(400, 'INVALID_ARCHIVE', 'File is not a valid Office document.');
  let eocd = -1;
  const minPos = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw httpError(400, 'INVALID_ARCHIVE', 'File is not a valid Office document.');
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw httpError(413, 'ARCHIVE_TOO_COMPLEX', 'Document contains too many parts.');
  const entries = new Map();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) throw httpError(400, 'INVALID_ARCHIVE', 'Corrupt document directory.');
    const flags = buf.readUInt16LE(offset + 8);
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const uncompSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.slice(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;
    if (flags & 0x1) throw httpError(400, 'ENCRYPTED_ARCHIVE', 'Encrypted documents are not supported.');
    if (name.includes('..') || name.startsWith('/') || name.includes('\\')) continue;
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) throw httpError(400, 'INVALID_ARCHIVE', 'Corrupt document part.');
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + lNameLen + lExtraLen;
    const data = buf.slice(start, start + compSize);
    let out;
    if (method === 0) out = data;
    else if (method === 8) {
      try { out = zlib.inflateRawSync(data, { maxOutputLength: MAX_UNCOMPRESSED_BYTES }); } catch (_) { throw httpError(400, 'INVALID_ARCHIVE', 'Document part could not be decompressed.'); }
    } else throw httpError(400, 'UNSUPPORTED_COMPRESSION', 'Unsupported compression in document.');
    total += out.length;
    if (uncompSize > MAX_UNCOMPRESSED_BYTES || total > MAX_UNCOMPRESSED_BYTES) throw httpError(413, 'ARCHIVE_TOO_LARGE', 'Document expands beyond the allowed size.');
    entries.set(name, out);
  }
  return entries;
}

function decodeXml(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function safeChar(code) {
  try { return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''; } catch (_) { return ''; }
}

function hasMacros(entries) {
  for (const name of entries.keys()) if (/vbaproject\.bin$/i.test(name) || /\.bin$/i.test(name) && /macro/i.test(name)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Format parsers -> rows of strings
// ---------------------------------------------------------------------------

function colIndex(ref) {
  const m = /^([A-Z]+)/.exec(ref || '');
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseXlsx(entries) {
  const shared = [];
  const ss = entries.get('xl/sharedStrings.xml');
  if (ss) {
    const xml = ss.toString('utf8');
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRe.exec(xml))) {
      const texts = [];
      const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let t;
      while ((t = tRe.exec(m[1]))) texts.push(decodeXml(t[1]));
      shared.push(texts.join(''));
    }
  }
  const workbook = entries.get('xl/workbook.xml');
  const sheetNames = [];
  if (workbook) {
    const re = /<sheet\b[^>]*\bname="([^"]*)"/g;
    let m;
    while ((m = re.exec(workbook.toString('utf8')))) sheetNames.push(decodeXml(m[1]));
  }
  const sheetFiles = [...entries.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => Number(/(\d+)/.exec(a.slice(13))[1]) - Number(/(\d+)/.exec(b.slice(13))[1]));
  const sheets = [];
  sheetFiles.forEach((file, idx) => {
    const xml = entries.get(file).toString('utf8');
    const rows = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g;
    let r;
    while ((r = rowRe.exec(xml))) {
      const body = r[1] || '';
      const cells = [];
      const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let c;
      while ((c = cellRe.exec(body))) {
        const attrs = c[1] || '';
        const inner = c[2] || '';
        const ref = /\br="([A-Z]+\d+)"/.exec(attrs);
        const type = (/\bt="([^"]+)"/.exec(attrs) || [])[1] || 'n';
        let value = '';
        if (type === 'inlineStr') {
          const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
          let t;
          while ((t = tRe.exec(inner))) value += decodeXml(t[1]);
        } else {
          const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
          const raw = v ? decodeXml(v[1]) : '';
          value = type === 's' ? (shared[Number(raw)] ?? '') : raw;
        }
        const ci = ref ? colIndex(ref[1]) : cells.length;
        while (cells.length < ci) cells.push('');
        cells[ci] = String(value).trim();
      }
      if (cells.some((x) => x !== '')) rows.push(cells);
      if (rows.length > 5000) break;
    }
    sheets.push({ name: sheetNames[idx] || ('Sheet' + (idx + 1)), rows });
  });
  return sheets;
}

function parseDocx(entries) {
  const doc = entries.get('word/document.xml');
  if (!doc) throw httpError(400, 'INVALID_DOCX', 'Document body not found.');
  const xml = doc.toString('utf8');
  const rows = [];
  const blockRe = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  const textOf = (frag) => {
    const parts = [];
    const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let t;
    while ((t = tRe.exec(frag))) parts.push(t[1] != null ? decodeXml(t[1]) : ' ');
    return parts.join('').trim();
  };
  let m;
  while ((m = blockRe.exec(xml))) {
    const block = m[0];
    if (block.startsWith('<w:tbl')) {
      const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
      let tr;
      while ((tr = trRe.exec(block))) {
        const cells = [];
        const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
        let tc;
        while ((tc = tcRe.exec(tr[1]))) cells.push(textOf(tc[1]));
        if (cells.some(Boolean)) rows.push(cells);
      }
    } else {
      const text = textOf(block);
      if (text) rows.push([text]);
    }
    if (rows.length > 5000) break;
  }
  return [{ name: 'Document', rows }];
}

function parseCsv(buf) {
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return [{ name: 'CSV', rows: rows.slice(0, 5000) }];
}

function parseKnowledgeFile(input = {}) {
  const filename = String(input.filename || '').trim();
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) throw httpError(415, 'UNSUPPORTED_FILE_TYPE', 'Only .xlsx, .docx and .csv knowledge files are accepted.');
  let buf;
  if (Buffer.isBuffer(input.buffer)) buf = input.buffer;
  else if (typeof input.base64 === 'string') {
    const b64 = input.base64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw httpError(400, 'INVALID_BASE64', 'File content is not valid base64.');
    buf = Buffer.from(b64, 'base64');
  } else throw httpError(400, 'FILE_REQUIRED', 'File content is required.');
  if (!buf.length) throw httpError(400, 'EMPTY_FILE', 'File is empty.');
  if (buf.length > MAX_FILE_BYTES) throw httpError(413, 'FILE_TOO_LARGE', 'Knowledge files are limited to 5 MB.');
  let sheets;
  if (ext === '.csv') sheets = parseCsv(buf);
  else {
    if (buf.readUInt32LE(0) !== 0x04034b50) throw httpError(400, 'INVALID_ARCHIVE', 'File is not a valid ' + ext + ' document.');
    const entries = readZipEntries(buf);
    if (hasMacros(entries)) throw httpError(422, 'MACROS_NOT_ALLOWED', 'Documents containing macros are not accepted.');
    sheets = ext === '.xlsx' ? parseXlsx(entries) : parseDocx(entries);
  }
  return { filename: path.basename(filename).slice(0, 160), extension: ext, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), sheets };
}

// ---------------------------------------------------------------------------
// Diff against canonical packs
// ---------------------------------------------------------------------------

function numbers(text) {
  return (String(text).match(/\d+(?:\.\d+)?/g) || []).map(Number);
}

function pctValue(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return n <= 1 ? Math.round(n * 1000) / 10 : n;
}

function diffParsed(parsed) {
  const genres = knowledge.genrePack();
  const platforms = knowledge.platformPack();
  const changes = [];
  const matches = [];
  const notes = [];
  const seen = new Set();
  const push = (list, item) => {
    const key = JSON.stringify(item);
    if (seen.has(key)) return;
    seen.add(key);
    list.push(item);
  };

  for (const sheet of parsed.sheets) {
    for (const row of sheet.rows) {
      const joined = row.join(' | ');
      if (/\bBB\d+\b/.test(joined)) notes.push('Ignored a source formula defect that referenced a non-existent cell (' + sheet.name + ').');
      const label = String(row[0] || '').replace(/^\d+\.\s*/, '').trim().toLowerCase();
      const genre = genres.find((g) => g.name.toLowerCase() === label || g.name.toLowerCase().split(' / ')[0] === label || (label === 'research / explainer' && g.id === 'educational_explainer'));
      if (genre && row.length >= 4) {
        const minAsl = Number(row[1]);
        const maxAsl = Number(row[2]);
        if (Number.isFinite(minAsl) && Number.isFinite(maxAsl) && minAsl > 0 && maxAsl >= minAsl && maxAsl < 30) {
          const same = minAsl === genre.minAsl && maxAsl === genre.maxAsl;
          push(same ? matches : changes, { pack: 'genres', key: genre.id, field: 'aslRange', current: [genre.minAsl, genre.maxAsl], proposed: [minAsl, maxAsl], sheet: sheet.name, resolution: same ? 'match' : 'review' });
        }
        const aRoll = Number(row[4]);
        if (Number.isFinite(aRoll) && aRoll > 0 && aRoll <= 1) {
          const proposed = Math.round(aRoll * 100);
          push(proposed === genre.aRollPct ? matches : changes, { pack: 'genres', key: genre.id, field: 'aRollPct', current: genre.aRollPct, proposed, sheet: sheet.name, resolution: proposed === genre.aRollPct ? 'match' : 'review' });
        }
        continue;
      }
      const platform = platforms.find((p) => label && (p.name.toLowerCase().startsWith(label) || label.startsWith(p.name.toLowerCase().split(' (')[0])));
      if (platform && row.length >= 8) {
        // Policy matrix layout: ... G min duration, H max raw %, I min face %, J min VO %, K max uncut s
        const cand = { minDurationSec: Number(row[6]), maxRawClipPct: pctValue(row[7]), minVoiceoverPct: pctValue(row[9]), maxUncutClipSec: Number(row[10]) };
        for (const [field, proposed] of Object.entries(cand)) {
          if (!Number.isFinite(proposed)) continue;
          const current = platform[field];
          if (proposed === current) { push(matches, { pack: 'platforms', key: platform.id, field, current, proposed, sheet: sheet.name, resolution: 'match' }); continue; }
          const stricterProposed = field.startsWith('min') ? proposed > current : proposed < current;
          push(changes, { pack: 'platforms', key: platform.id, field, current, proposed, sheet: sheet.name, resolution: stricterProposed ? 'proposed_is_stricter_review' : 'keep_current_stricter' });
        }
      }
      if (/completion/i.test(joined) && /IF\(/i.test(joined)) {
        const bands = numbers(joined).filter((n) => n > 0 && n < 1).map((n) => Math.round(n * 100));
        if (bands.length) notes.push('Length-banded completion values found: ' + bands.join(' / ') + '%. Current canonical targets: ' + knowledge.COMPLETION_BANDS.map((b) => b.targetPct).join(' / ') + '% (strictest retained).');
      }
    }
  }
  return {
    summary: { changes: changes.length, matches: matches.length, notes: notes.length },
    changes: changes.slice(0, 200),
    matches: matches.slice(0, 200),
    notes: [...new Set(notes)].slice(0, 50),
  };
}

// ---------------------------------------------------------------------------
// Tenant-scoped proposal store
// ---------------------------------------------------------------------------

function storeRoot() {
  return process.env.SI_KNOWLEDGE_DATA_DIR || path.join(__dirname, '..', '..', '..', '..', 'tmp', 'knowledge-packs');
}

function safeSegment(v, label) {
  const s = String(v || '').trim();
  if (!s) throw httpError(403, 'TENANT_SCOPE_REQUIRED', label + ' is required.');
  return s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
}

function scopeFile(scope = {}) {
  const org = safeSegment(scope.organizationId, 'organizationId');
  const project = safeSegment(scope.projectId || 'default', 'projectId');
  return path.join(storeRoot(), org, project + '.json');
}

function readStore(scope) {
  const file = scopeFile(scope);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return { proposals: [], applied: [] }; }
}

function writeStore(scope, data) {
  const file = scopeFile(scope);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function proposeImport(scope, input = {}) {
  const parsed = parseKnowledgeFile(input);
  const diff = diffParsed(parsed);
  const proposal = {
    id: 'kp_' + crypto.randomBytes(6).toString('hex'),
    filename: parsed.filename,
    extension: parsed.extension,
    bytes: parsed.bytes,
    sha256: parsed.sha256,
    sheets: parsed.sheets.map((s) => ({ name: s.name, rows: s.rows.length })),
    status: 'pending_approval',
    dryRun: true,
    createdAt: new Date().toISOString(),
    baseKnowledgeVersion: knowledge.KNOWLEDGE_VERSION,
    diff,
  };
  if (input.persist !== false) {
    const store = readStore(scope);
    store.proposals = [proposal, ...(store.proposals || [])].slice(0, 50);
    writeStore(scope, store);
  }
  return proposal;
}

function listProposals(scope) {
  const store = readStore(scope);
  return { proposals: store.proposals || [], applied: store.applied || [], knowledgeVersion: knowledge.KNOWLEDGE_VERSION };
}

function approveProposal(scope, proposalId, opts = {}) {
  if (opts.isAdmin !== true) throw httpError(403, 'ADMIN_APPROVAL_REQUIRED', 'Only an organization admin can approve knowledge pack updates.');
  if (opts.approved !== true) throw httpError(428, 'APPROVAL_REQUIRED', 'Explicit approved: true is required.');
  const store = readStore(scope);
  const proposal = (store.proposals || []).find((p) => p.id === String(proposalId));
  if (!proposal) throw httpError(404, 'PROPOSAL_NOT_FOUND', 'Knowledge proposal not found.');
  if (proposal.status !== 'pending_approval') throw httpError(409, 'PROPOSAL_NOT_PENDING', 'Proposal is already ' + proposal.status + '.');
  proposal.status = 'approved';
  proposal.approvedAt = new Date().toISOString();
  proposal.approvedBy = String(opts.actor || 'admin').slice(0, 120);
  // Approved changes are recorded as an overlay for review; canonical engine values stay code-owned.
  store.applied = [{ proposalId: proposal.id, filename: proposal.filename, approvedAt: proposal.approvedAt, changes: proposal.diff.changes }, ...(store.applied || [])].slice(0, 50);
  writeStore(scope, store);
  return proposal;
}

function rejectProposal(scope, proposalId, opts = {}) {
  if (opts.isAdmin !== true) throw httpError(403, 'ADMIN_APPROVAL_REQUIRED', 'Only an organization admin can reject knowledge pack updates.');
  const store = readStore(scope);
  const proposal = (store.proposals || []).find((p) => p.id === String(proposalId));
  if (!proposal) throw httpError(404, 'PROPOSAL_NOT_FOUND', 'Knowledge proposal not found.');
  proposal.status = 'rejected';
  proposal.rejectedAt = new Date().toISOString();
  writeStore(scope, store);
  return proposal;
}

module.exports = {
  MAX_FILE_BYTES,
  ALLOWED_EXTENSIONS,
  readZipEntries,
  parseKnowledgeFile,
  diffParsed,
  proposeImport,
  listProposals,
  approveProposal,
  rejectProposal,
};
