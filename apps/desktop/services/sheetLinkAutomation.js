/**
 * Spreadsheet Link-to-Social Content & Video Automation Service
 * Supports Google Sheets (public CSV export or private Sheets API v4) and
 * Excel (.xlsx, .xls) / CSV files, scheduled checking (hourly/daily/weekly/monthly),
 * configurable links-per-run pulling with deduplication, deep link research,
 * branded content & multi-size video rendering, and scheduled/immediate social posting.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const { isFacebookPlatform, normalizeFacebookPlacement, normalizeFacebookTarget } = require('./platforms/facebookStories');
const xml2js = require('xml2js');

const execFileAsync = promisify(execFile);

const STORAGE_RULES_KEY = 'sheetLinkAutomation_rules';
const STORAGE_HISTORY_KEY = 'sheetLinkAutomation_history';
const MAX_HISTORY_ENTRIES = 100;
const MAX_FETCH_BYTES = 4 * 1024 * 1024; // 4 MB
const FETCH_TIMEOUT_MS = 18000;

const VALID_FREQUENCIES = new Set(['hourly', 'daily', 'weekly', 'monthly']);
const VALID_OUTPUT_MODES = new Set(['post_only', 'video_only', 'content_and_video']);
const VALID_ASPECT_RATIOS = new Set(['9:16', '16:9', '1:1', 'both']);

const ASPECT_DIMENSIONS = {
  '9:16': { width: 1080, height: 1920, label: 'vertical_9x16' },
  '16:9': { width: 1920, height: 1080, label: 'landscape_16x9' },
  '1:1': { width: 1080, height: 1080, label: 'square_1x1' },
};

// ---------------------------------------------------------------------------
// Security: SSRF-safe URL validation & path safety
// ---------------------------------------------------------------------------

function isPrivateOrReservedIpv4(ip) {
  const parts = String(ip).split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedHost(hostname) {
  if (!hostname) return true;
  const host = String(hostname).trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || host.endsWith('.internal')
    || host === 'metadata.google.internal'
    || host === '0.0.0.0'
    || host === '::'
    || host === '::1'
  ) {
    return true;
  }
  // IPv4 literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return isPrivateOrReservedIpv4(host);
  }
  // Decimal/hex/octal single-integer IPv4 obfuscation (e.g. 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }
  // IPv6 private / link-local / loopback / IPv4-mapped
  if (host.includes(':')) {
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice(7);
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(mapped)) return isPrivateOrReservedIpv4(mapped);
      return true;
    }
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd') || host === '::1') {
      return true;
    }
  }
  return false;
}

function validateSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'URL is required' };
  }
  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: `Disallowed URL protocol: ${parsed.protocol}` };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs with embedded credentials are not allowed' };
  }
  if (isPrivateOrReservedHost(parsed.hostname)) {
    return { ok: false, error: `Blocked private or loopback host: ${parsed.hostname}` };
  }
  return { ok: true, url: parsed.toString(), parsed };
}

function normalizeUrlForDedup(rawUrl) {
  const check = validateSafeHttpUrl(rawUrl);
  if (!check.ok) return String(rawUrl || '').trim().toLowerCase();
  const u = new URL(check.url);
  u.hash = '';
  // Strip common tracking query params so UTM variants don't double-post
  const stripParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'];
  for (const p of stripParams) u.searchParams.delete(p);
  const pathClean = u.pathname.replace(/\/+$/, '') || '/';
  u.pathname = pathClean;
  return u.toString().toLowerCase();
}

async function safeHttpGet(rawUrl, options = {}) {
  const check = validateSafeHttpUrl(rawUrl);
  if (!check.ok) throw new Error(check.error);

  const maxRedirects = options.maxRedirects ?? 4;
  let currentUrl = check.url;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await axios.get(currentUrl, {
      timeout: options.timeoutMs || FETCH_TIMEOUT_MS,
      maxContentLength: options.maxBytes || MAX_FETCH_BYTES,
      maxBodyLength: options.maxBytes || MAX_FETCH_BYTES,
      responseType: options.responseType || 'text',
      maxRedirects: 0,
      validateStatus: (s) => s >= 200 && s < 400,
      headers: {
        'User-Agent': 'SocialImperialism-ResearchBot/1.0 (+https://socialimperialism.com)',
        Accept: options.accept || 'text/html,application/xhtml+xml,text/csv,application/json;q=0.9,*/*;q=0.8',
        ...(options.headers || {}),
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers?.location) {
      const nextUrl = new URL(res.headers.location, currentUrl).toString();
      const nextCheck = validateSafeHttpUrl(nextUrl);
      if (!nextCheck.ok) {
        throw new Error(`Redirect target blocked: ${nextCheck.error}`);
      }
      currentUrl = nextCheck.url;
      continue;
    }
    return { status: res.status, data: res.data, headers: res.headers, finalUrl: currentUrl };
  }
  throw new Error('Too many redirects while fetching URL');
}

// ---------------------------------------------------------------------------
// Google Sheets URL Normalization
// ---------------------------------------------------------------------------

function normalizeGoogleSheetUrl(rawUrl, sheetTab) {
  const check = validateSafeHttpUrl(rawUrl);
  if (!check.ok) throw new Error(check.error);
  const u = check.parsed;
  const host = u.hostname.toLowerCase();
  if (!host.includes('docs.google.com') && !host.includes('sheets.googleapis.com')) {
    return { isGoogleSheet: false, csvUrl: check.url, sheetId: null, gid: null };
  }
  const idMatch = u.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) {
    throw new Error('Could not extract Google Sheet ID from URL. Expected https://docs.google.com/spreadsheets/d/<ID>/...');
  }
  const sheetId = idMatch[1];
  let gid = u.searchParams.get('gid') || null;
  if (!gid && u.hash) {
    const hashMatch = u.hash.match(/gid=(\d+)/);
    if (hashMatch) gid = hashMatch[1];
  }
  const tabTrim = typeof sheetTab === 'string' ? sheetTab.trim() : '';
  if (!gid && /^\d+$/.test(tabTrim)) gid = tabTrim;

  const csvParams = new URLSearchParams({ format: 'csv' });
  if (gid) csvParams.set('gid', gid);
  else if (tabTrim) csvParams.set('sheet', tabTrim);

  const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?${csvParams.toString()}`;
  const range = tabTrim && !/^\d+$/.test(tabTrim) ? `'${tabTrim.replace(/'/g, "''")}'!A1:ZZ5000` : 'A1:ZZ5000';
  const apiUrl = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(range)}`;
  return { isGoogleSheet: true, sheetId, gid, csvUrl, apiUrl };
}

// ---------------------------------------------------------------------------
// CSV & Native Zero-Dependency XLSX / XLS Parsing
// ---------------------------------------------------------------------------

function parseCsvText(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
}

function readZipEntries(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid XLSX archive: missing ZIP end-of-central-directory');
  }
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  let offset = cdOffset;
  const cdEnd = cdOffset + cdSize;
  while (offset + 46 <= cdEnd && offset + 46 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.slice(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > buf.length) continue;
    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.length) continue;

    const rawSlice = buf.slice(dataStart, dataEnd);
    let content;
    if (method === 0) {
      content = rawSlice;
    } else if (method === 8) {
      content = zlib.inflateRawSync(rawSlice);
    } else {
      continue;
    }
    entries.set(name.replace(/^\/+/, ''), content);
  }
  return entries;
}

function colLettersToIndex(letters) {
  let idx = 0;
  const upper = String(letters || '').toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function extractXmlText(node) {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractXmlText).join('');
  if (typeof node === 'object') {
    if (typeof node._ === 'string') return node._;
    let out = '';
    for (const [k, v] of Object.entries(node)) {
      if (k === '$') continue;
      out += extractXmlText(v);
    }
    return out;
  }
  return '';
}

async function parseXlsxBuffer(buffer, sheetTab) {
  const entries = readZipEntries(buffer);
  const parser = new xml2js.Parser({ explicitArray: true, preserveChildrenOrder: true });

  // 1. Shared strings
  const sharedStrings = [];
  if (entries.has('xl/sharedStrings.xml')) {
    const ssXml = entries.get('xl/sharedStrings.xml').toString('utf8');
    const ssParsed = await parser.parseStringPromise(ssXml);
    const sis = ssParsed?.sst?.si || [];
    for (const si of sis) {
      sharedStrings.push(extractXmlText(si));
    }
  }

  // 2. Discover workbook sheets & target worksheet path
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const sheetNames = [];
  if (entries.has('xl/workbook.xml')) {
    const wbParsed = await parser.parseStringPromise(entries.get('xl/workbook.xml').toString('utf8'));
    const sheets = wbParsed?.workbook?.sheets?.[0]?.sheet || [];
    const relMap = new Map();
    if (entries.has('xl/_rels/workbook.xml.rels')) {
      const relsParsed = await parser.parseStringPromise(entries.get('xl/_rels/workbook.xml.rels').toString('utf8'));
      const rels = relsParsed?.Relationships?.Relationship || [];
      for (const r of rels) {
        if (r.$?.Id && r.$?.Target) {
          const target = r.$.Target.replace(/^\/+/, '');
          relMap.set(r.$.Id, target.startsWith('xl/') ? target : `xl/${target}`);
        }
      }
    }
    let chosenRid = null;
    for (let i = 0; i < sheets.length; i += 1) {
      const s = sheets[i].$ || {};
      const name = s.name || `Sheet${i + 1}`;
      sheetNames.push(name);
      const rid = s['r:id'] || s.id;
      if (sheetTab && String(name).toLowerCase() === String(sheetTab).trim().toLowerCase()) {
        chosenRid = rid;
      } else if (!chosenRid && i === 0) {
        chosenRid = rid;
      }
    }
    if (chosenRid && relMap.has(chosenRid)) {
      sheetPath = relMap.get(chosenRid);
    }
  }

  if (!entries.has(sheetPath)) {
    const fallback = Array.from(entries.keys()).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
    if (!fallback) throw new Error('No worksheet found inside XLSX file');
    sheetPath = fallback;
  }

  // 3. Parse hyperlink relationships for the chosen sheet (if any)
  const hyperlinkByRef = new Map();
  const sheetRelPath = sheetPath.replace('xl/worksheets/', 'xl/worksheets/_rels/') + '.rels';
  const sheetRelMap = new Map();
  if (entries.has(sheetRelPath)) {
    try {
      const sRels = await parser.parseStringPromise(entries.get(sheetRelPath).toString('utf8'));
      for (const r of sRels?.Relationships?.Relationship || []) {
        if (r.$?.Id && r.$?.Target) sheetRelMap.set(r.$.Id, r.$.Target);
      }
    } catch { /* ignore malformed rels */ }
  }

  // 4. Parse worksheet XML
  const wsParsed = await parser.parseStringPromise(entries.get(sheetPath).toString('utf8'));
  const hyperlinks = wsParsed?.worksheet?.hyperlinks?.[0]?.hyperlink || [];
  for (const h of hyperlinks) {
    const ref = h.$?.ref;
    const rid = h.$?.['r:id'];
    if (ref && rid && sheetRelMap.has(rid)) {
      hyperlinkByRef.set(ref.toUpperCase(), sheetRelMap.get(rid));
    }
  }

  const xmlRows = wsParsed?.worksheet?.sheetData?.[0]?.row || [];
  const rows = [];
  for (const r of xmlRows) {
    const cells = r.c || [];
    const rowArr = [];
    for (let idx = 0; idx < cells.length; idx += 1) {
      const c = cells[idx];
      const ref = (c.$?.r || '').toUpperCase();
      const colMatch = ref.match(/^([A-Z]+)/);
      const colIdx = colMatch ? colLettersToIndex(colMatch[1]) : idx;
      const type = c.$?.t || '';
      let val = '';
      if (type === 's') {
        const sIdx = Number(c.v?.[0]);
        val = Number.isInteger(sIdx) && sharedStrings[sIdx] != null ? sharedStrings[sIdx] : '';
      } else if (type === 'inlineStr') {
        val = extractXmlText(c.is);
      } else if (c.v && c.v[0] != null) {
        val = extractXmlText(c.v[0]);
      }
      // If cell has a hyperlink target and cell text is not already a URL, prefer the hyperlink URL
      if (ref && hyperlinkByRef.has(ref) && !/^https?:\/\//i.test(val.trim())) {
        val = hyperlinkByRef.get(ref);
      }
      while (rowArr.length <= colIdx) rowArr.push('');
      rowArr[colIdx] = String(val || '').trim();
    }
    if (rowArr.some((cell) => cell !== '')) {
      rows.push(rowArr);
    }
  }
  return { rows, sheetNames, selectedSheet: sheetPath };
}

function parseHtmlOrXmlTableFallback(text) {
  const rows = [];
  const trMatches = String(text || '').match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trMatches) {
    const cells = [];
    const tdMatches = tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || [];
    for (const td of tdMatches) {
      const hrefMatch = td.match(/href=["'](https?:\/\/[^"']+)["']/i);
      const stripped = td.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      cells.push(hrefMatch ? hrefMatch[1] : stripped);
    }
    if (cells.some(Boolean)) rows.push(cells);
  }
  return rows;
}

async function parseSpreadsheetBuffer(buffer, { fileName = '', sheetTab = '' } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const ext = path.extname(fileName || '').toLowerCase();
  const isZipMagic = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;

  if (ext === '.xlsx' || isZipMagic) {
    return parseXlsxBuffer(buf, sheetTab);
  }
  const text = buf.toString('utf8');
  if (ext === '.xls' && /<table|<tr/i.test(text)) {
    return { rows: parseHtmlOrXmlTableFallback(text), sheetNames: ['Sheet1'], selectedSheet: 'Sheet1' };
  }
  // Tab-separated fallback if no commas in first line
  const firstLine = text.split(/\r?\n/)[0] || '';
  if (firstLine.includes('\t') && !firstLine.includes(',')) {
    const rows = text
      .split(/\r?\n/)
      .map((line) => line.split('\t').map((c) => c.trim()))
      .filter((r) => r.some(Boolean));
    return { rows, sheetNames: ['Sheet1'], selectedSheet: 'Sheet1' };
  }
  return { rows: parseCsvText(text), sheetNames: ['CSV'], selectedSheet: 'CSV' };
}

function extractUrlFromCell(cellValue) {
  const str = String(cellValue || '').trim();
  if (!str) return null;
  const match = str.match(/https?:\/\/[^\s<>"')\]]+/i);
  return match ? match[0].replace(/[.,;!?]+$/, '') : null;
}

function extractLinksFromRows(rows, options = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { headers: [], detectedUrlColumn: null, links: [], skippedInvalid: [] };
  }

  // Detect whether row 0 is a header row (doesn't contain a URL)
  const firstRowHasUrl = rows[0].some((c) => !!extractUrlFromCell(c));
  const headers = firstRowHasUrl
    ? rows[0].map((_, idx) => `Column ${idx + 1}`)
    : rows[0].map((h, idx) => String(h || '').trim() || `Column ${idx + 1}`);
  const dataRows = firstRowHasUrl ? rows : rows.slice(1);

  // Resolve URL column index
  let urlColIdx = -1;
  const requestedCol = options.urlColumn != null ? String(options.urlColumn).trim() : '';
  if (requestedCol) {
    if (/^\d+$/.test(requestedCol)) {
      urlColIdx = Number(requestedCol);
    } else if (/^[A-Za-z]{1,3}$/.test(requestedCol) && !headers.some((h) => h.toLowerCase() === requestedCol.toLowerCase())) {
      urlColIdx = colLettersToIndex(requestedCol);
    } else {
      urlColIdx = headers.findIndex((h) => h.toLowerCase() === requestedCol.toLowerCase());
    }
  }

  if (urlColIdx < 0) {
    // Auto-detect column with most http(s) URLs
    const counts = new Map();
    for (const r of dataRows) {
      r.forEach((cell, idx) => {
        if (extractUrlFromCell(cell)) counts.set(idx, (counts.get(idx) || 0) + 1);
      });
    }
    let bestIdx = -1;
    let bestCount = 0;
    for (const [idx, count] of counts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestIdx = idx;
      }
    }
    urlColIdx = bestIdx;
  }

  // Optional title/notes column auto-detection
  const titleColIdx = options.titleColumn
    ? headers.findIndex((h) => h.toLowerCase() === String(options.titleColumn).trim().toLowerCase())
    : headers.findIndex((h) => /title|topic|headline|name/i.test(h));
  const notesColIdx = options.notesColumn
    ? headers.findIndex((h) => h.toLowerCase() === String(options.notesColumn).trim().toLowerCase())
    : headers.findIndex((h) => /note|angle|prompt|context|desc|category/i.test(h));

  const seen = new Set();
  const links = [];
  const skippedInvalid = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const r = dataRows[i] || [];
    const candidate = urlColIdx >= 0
      ? extractUrlFromCell(r[urlColIdx])
      : r.map(extractUrlFromCell).find(Boolean);
    if (!candidate) continue;

    const check = validateSafeHttpUrl(candidate);
    if (!check.ok) {
      skippedInvalid.push({ rowIndex: i + (firstRowHasUrl ? 1 : 2), rawUrl: candidate, reason: check.error });
      continue;
    }
    const normalizedUrl = normalizeUrlForDedup(check.url);
    if (seen.has(normalizedUrl)) continue;
    seen.add(normalizedUrl);

    const rowHash = crypto.createHash('sha1').update(`${normalizedUrl}|${r.join('|')}`).digest('hex').slice(0, 12);
    links.push({
      rowIndex: i + (firstRowHasUrl ? 1 : 2),
      url: check.url,
      normalizedUrl,
      rowHash,
      title: titleColIdx >= 0 && r[titleColIdx] ? String(r[titleColIdx]).trim() : '',
      notes: notesColIdx >= 0 && r[notesColIdx] ? String(r[notesColIdx]).trim() : '',
      rawRow: r,
    });
  }

  return {
    headers,
    detectedUrlColumn: urlColIdx >= 0 ? (headers[urlColIdx] || `Column ${urlColIdx + 1}`) : null,
    links,
    skippedInvalid,
  };
}

async function fetchLinksFromSource(source, deps = {}) {
  const httpGet = deps.httpGet || safeHttpGet;
  const sourceType = String(source?.sourceType || 'google_sheet').toLowerCase();

  let parsed = { rows: [], sheetNames: [], selectedSheet: '' };

  if (sourceType === 'google_sheet') {
    const norm = normalizeGoogleSheetUrl(source.sheetUrl, source.sheetTab);
    if (norm.isGoogleSheet && (source.googleAccessToken || source.googleApiKey)) {
      const headers = source.googleAccessToken
        ? { Authorization: `Bearer ${source.googleAccessToken}` }
        : {};
      const apiUrl = source.googleApiKey
        ? `${norm.apiUrl}?key=${encodeURIComponent(source.googleApiKey)}`
        : norm.apiUrl;
      const res = await httpGet(apiUrl, { headers, responseType: 'json', accept: 'application/json' });
      const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
      parsed = { rows: Array.isArray(data?.values) ? data.values : [], sheetNames: [source.sheetTab || 'Sheet1'], selectedSheet: source.sheetTab || 'Sheet1' };
    } else {
      const res = await httpGet(norm.csvUrl, { responseType: 'text', accept: 'text/csv,text/plain,*/*' });
      parsed = { rows: parseCsvText(res.data), sheetNames: [source.sheetTab || 'Sheet1'], selectedSheet: source.sheetTab || 'Sheet1' };
    }
  } else if (sourceType === 'excel_upload' || sourceType === 'csv_upload') {
    if (!source.fileBase64) throw new Error('Uploaded spreadsheet data (fileBase64) is missing');
    const cleanB64 = String(source.fileBase64).replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length > 15 * 1024 * 1024) throw new Error('Spreadsheet exceeds 15 MB limit');
    parsed = await parseSpreadsheetBuffer(buf, { fileName: source.fileName || 'sheet.xlsx', sheetTab: source.sheetTab });
  } else if (sourceType === 'excel_path') {
    const filePath = String(source.filePath || '').trim();
    if (!filePath) throw new Error('Local Excel/CSV file path is required');
    const ext = path.extname(filePath).toLowerCase();
    if (!['.xlsx', '.xls', '.csv', '.tsv'].includes(ext)) {
      throw new Error('Only .xlsx, .xls, .csv, or .tsv files are supported');
    }
    if (!fs.existsSync(filePath)) throw new Error(`Spreadsheet file not found: ${filePath}`);
    const buf = fs.readFileSync(filePath);
    parsed = await parseSpreadsheetBuffer(buf, { fileName: path.basename(filePath), sheetTab: source.sheetTab });
  } else {
    throw new Error(`Unsupported sourceType: ${sourceType}`);
  }

  const extracted = extractLinksFromRows(parsed.rows, {
    urlColumn: source.urlColumn,
    titleColumn: source.titleColumn,
    notesColumn: source.notesColumn,
  });

  return {
    ...extracted,
    totalRows: parsed.rows.length,
    sheetNames: parsed.sheetNames,
    selectedSheet: parsed.selectedSheet,
  };
}

// ---------------------------------------------------------------------------
// Schedule Cadence & Posting Time Math
// ---------------------------------------------------------------------------

function computeNextRunAt(frequency, fromDate = new Date()) {
  const base = fromDate instanceof Date ? new Date(fromDate.getTime()) : new Date(fromDate);
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const freq = VALID_FREQUENCIES.has(frequency) ? frequency : 'daily';

  const next = new Date(safeBase.getTime());
  if (freq === 'hourly') {
    next.setHours(next.getHours() + 1);
  } else if (freq === 'daily') {
    next.setDate(next.getDate() + 1);
  } else if (freq === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (freq === 'monthly') {
    next.setMonth(next.getMonth() + 1);
  }
  return next.toISOString();
}

function isRuleDue(rule, now = new Date()) {
  if (!rule || !rule.enabled) return false;
  if (!rule.nextRunAt) return true;
  const nextMs = new Date(rule.nextRunAt).getTime();
  if (Number.isNaN(nextMs)) return true;
  return now.getTime() >= nextMs;
}

function parsePostTime(postTimeStr) {
  const m = String(postTimeStr || '09:00').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return { hours: 9, minutes: 0 };
  const hours = Math.min(23, Math.max(0, Number(m[1])));
  const minutes = Math.min(59, Math.max(0, Number(m[2])));
  return { hours, minutes };
}

function computePostScheduleTimes(count, options = {}) {
  const now = options.now instanceof Date ? new Date(options.now.getTime()) : new Date();
  const staggerMinutes = Math.max(0, Math.min(1440, Number(options.staggerMinutes ?? 60) || 0));
  const times = [];

  if (options.publishImmediately) {
    for (let i = 0; i < count; i += 1) {
      times.push(new Date(now.getTime() + i * Math.max(1, staggerMinutes) * 60000).toISOString());
    }
    return times;
  }

  const { hours, minutes } = parsePostTime(options.postTime || '09:00');
  const firstSlot = new Date(now.getTime());
  firstSlot.setSeconds(0, 0);
  firstSlot.setHours(hours, minutes, 0, 0);
  // If today's preferred post time has already passed (within 2 min buffer), schedule for tomorrow
  if (firstSlot.getTime() <= now.getTime() + 2 * 60000) {
    firstSlot.setDate(firstSlot.getDate() + 1);
  }

  for (let i = 0; i < count; i += 1) {
    times.push(new Date(firstSlot.getTime() + i * staggerMinutes * 60000).toISOString());
  }
  return times;
}

// ---------------------------------------------------------------------------
// Deep Link Research Pipeline
// ---------------------------------------------------------------------------

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function extractArticleFromHtml(html, url) {
  const raw = String(html || '');
  const getMeta = (attr, name) => {
    const re = new RegExp(`<meta[^>]*${attr}=["']${name}["'][^>]*content=["']([^"']+)["']|<meta[^>]*content=["']([^"']+)["'][^>]*${attr}=["']${name}["']`, 'i');
    const m = raw.match(re);
    return decodeHtmlEntities((m && (m[1] || m[2])) || '').trim();
  };

  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = getMeta('property', 'og:title')
    || getMeta('name', 'twitter:title')
    || decodeHtmlEntities(titleMatch ? titleMatch[1] : '').replace(/\s+/g, ' ').trim();

  const description = getMeta('property', 'og:description')
    || getMeta('name', 'description')
    || getMeta('name', 'twitter:description');

  const ogImage = getMeta('property', 'og:image') || getMeta('name', 'twitter:image') || '';

  const cleaned = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ');

  const headings = [];
  const hMatches = cleaned.match(/<h[1-3][^>]*>[\s\S]*?<\/h[1-3]>/gi) || [];
  for (const h of hMatches) {
    const t = decodeHtmlEntities(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (t.length >= 6 && t.length <= 160 && !headings.includes(t)) headings.push(t);
    if (headings.length >= 8) break;
  }

  const paragraphs = [];
  const pMatches = cleaned.match(/<p[^>]*>[\s\S]*?<\/p>/gi) || [];
  for (const p of pMatches) {
    const t = decodeHtmlEntities(p.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (t.length >= 40) paragraphs.push(t);
    if (paragraphs.length >= 16) break;
  }

  const bodyText = paragraphs.join('\n\n').slice(0, 6000);
  // Extract numbers/percentages/dollar stats for punchy takeaways
  const stats = [];
  for (const p of paragraphs) {
    const sentences = p.split(/(?<=[.!?])\s+/);
    for (const s of sentences) {
      if (/\b(\d+(\.\d+)?%|\$\d+|\d{1,3}(,\d{3})+\b|\d+x\b)/i.test(s) && s.length <= 220) {
        if (!stats.includes(s)) stats.push(s);
        if (stats.length >= 5) break;
      }
    }
    if (stats.length >= 5) break;
  }

  let domain = '';
  try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch { domain = ''; }

  return { title, description, ogImage, headings, paragraphs, bodyText, stats, domain };
}

function buildFallbackResearchBrief(linkItem, extracted, ruleContext = {}) {
  const title = linkItem.title || extracted.title || extracted.domain || 'Industry Insight';
  const summary = extracted.description
    || (extracted.paragraphs[0] || '').slice(0, 280)
    || `Deep breakdown of ${title} from ${extracted.domain || 'the source article'}.`;

  const keyTakeaways = [];
  for (const h of extracted.headings.slice(0, 4)) keyTakeaways.push(h);
  for (const st of extracted.stats.slice(0, 2)) {
    if (keyTakeaways.length < 5) keyTakeaways.push(st);
  }
  if (keyTakeaways.length === 0) {
    keyTakeaways.push(summary);
    if (linkItem.notes) keyTakeaways.push(linkItem.notes);
  }

  const domainTag = (extracted.domain || 'insights').split('.')[0].replace(/[^a-z0-9]/gi, '');
  const hashtags = [
    '#Insights',
    '#DeepDive',
    domainTag ? `#${domainTag}` : '#Trending',
    '#Strategy',
  ];

  const hook = `Here is what actually matters in "${title}"`;
  const bullets = keyTakeaways.slice(0, 3).map((t) => `• ${t}`).join('\n');
  const defaultPost = `${hook}\n\n${summary}\n\n${bullets}\n\nSource: ${linkItem.url}\n${hashtags.join(' ')}`;

  const scenes = [
    { heading: title.slice(0, 72), caption: hook, durationSec: 4 },
    ...keyTakeaways.slice(0, 3).map((t, i) => ({
      heading: `Key Takeaway ${i + 1}`,
      caption: t.slice(0, 140),
      durationSec: 4,
    })),
    { heading: 'Read the Full Breakdown', caption: `Full source: ${extracted.domain || linkItem.url}`, durationSec: 3 },
  ];

  return {
    url: linkItem.url,
    domain: extracted.domain,
    title,
    summary,
    keyTakeaways,
    stats: extracted.stats,
    headings: extracted.headings,
    ogImage: extracted.ogImage,
    hashtags,
    sourceCitation: `${title} — ${extracted.domain || linkItem.url}`,
    brandTone: ruleContext.brandTone || 'authoritative and engaging',
    socialPosts: {
      default: defaultPost,
      twitter: `${title.slice(0, 120)} — ${keyTakeaways[0]?.slice(0, 90) || summary.slice(0, 90)} ${linkItem.url} ${hashtags.slice(0, 2).join(' ')}`.slice(0, 280),
      linkedin: defaultPost,
      instagram: `${hook}\n\n${bullets}\n\nSave this for later and check the link in bio.\n${hashtags.join(' ')}`,
      facebook: defaultPost,
      youtube: `${title}\n\n${summary}\n\nKey Takeaways:\n${bullets}\n\nSource: ${linkItem.url}`,
    },
    videoScript: {
      hook,
      scenes,
      cta: `Follow for more deep research breakdowns. Source: ${extracted.domain || 'link in description'}.`,
      narration: [hook, summary, ...keyTakeaways.slice(0, 3), `Full source at ${extracted.domain || linkItem.url}.`.trim()].join(' '),
    },
    researchedAt: new Date().toISOString(),
  };
}

async function deepResearchLink(linkItem, options = {}) {
  const httpGet = options.httpGet || safeHttpGet;
  const generateAI = typeof options.generateAI === 'function' ? options.generateAI : null;

  let extracted = {
    title: linkItem.title || '',
    description: '',
    ogImage: '',
    headings: [],
    paragraphs: [],
    bodyText: '',
    stats: [],
    domain: '',
  };
  let fetchWarning = null;

  try {
    const res = await httpGet(linkItem.url, { responseType: 'text', timeoutMs: options.timeoutMs || FETCH_TIMEOUT_MS });
    extracted = extractArticleFromHtml(res.data, res.finalUrl || linkItem.url);
  } catch (err) {
    fetchWarning = err.message;
    try { extracted.domain = new URL(linkItem.url).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
  }

  const fallback = buildFallbackResearchBrief(linkItem, extracted, options);
  if (fetchWarning) fallback.fetchWarning = fetchWarning;

  if (!generateAI) return fallback;

  try {
    const prompt = [
      'You are a senior research strategist and short-form video scriptwriter.',
      'Analyze the following researched web source and return ONLY valid JSON with keys:',
      'title, summary, keyTakeaways (array of 3-5 concise bullets), hashtags (array of 3-5 #tags),',
      'socialPosts ({ default, twitter, linkedin, instagram, facebook, youtube }),',
      'videoScript ({ hook, scenes: [{ heading, caption, durationSec }], cta, narration }).',
      `Brand/Tone: ${options.brandTone || 'authoritative, clear, value-first'}`,
      linkItem.notes ? `Editor Notes: ${linkItem.notes}` : '',
      `Source URL: ${linkItem.url}`,
      `Extracted Title: ${extracted.title || linkItem.title}`,
      `Meta Description: ${extracted.description}`,
      `Headings: ${extracted.headings.join(' | ')}`,
      `Stats Found: ${extracted.stats.join(' | ')}`,
      `Article Excerpt:\n${extracted.bodyText.slice(0, 3500)}`,
    ].filter(Boolean).join('\n');

    const aiRaw = await generateAI(prompt);
    const text = typeof aiRaw === 'string' ? aiRaw : (aiRaw?.text || aiRaw?.content || '');
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        ...fallback,
        ...parsed,
        socialPosts: { ...fallback.socialPosts, ...(parsed.socialPosts || {}) },
        videoScript: {
          ...fallback.videoScript,
          ...(parsed.videoScript || {}),
          scenes: Array.isArray(parsed.videoScript?.scenes) && parsed.videoScript.scenes.length
            ? parsed.videoScript.scenes
            : fallback.videoScript.scenes,
        },
        aiEnriched: true,
      };
    }
  } catch {
    // Fall back cleanly to deterministic research brief
  }

  return fallback;
}

// ---------------------------------------------------------------------------
// Branded Multi-Size Video Rendering (FFmpeg)
// ---------------------------------------------------------------------------

function resolveMediaOutputDir(customDir) {
  const dir = customDir || path.join(os.tmpdir(), 'social-imperialism-sheet-videos');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const activeRuleRuns = new Set();

function resolveSystemFontFile() {
  const candidates = [
    "C:\\Windows\\Fonts\\segoeui.ttf",
    "C:\\Windows\\Fonts\\arial.ttf",
    "C:\\Windows\\Fonts\\calibri.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
  ];
  for (const f of candidates) {
    try { if (fs.existsSync(f)) return f; } catch { /* ignore */ }
  }
  return null;
}

function escapeFfmpegPathForFilter(filePath) {
  return String(filePath).replace(/\\/g, '/').replace(/:/g, '\\:');
}

function wrapLines(text, maxChars) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 5).join('\n');
}

async function renderSingleAspectVideo(brief, aspectRatio, options = {}) {
  const dims = ASPECT_DIMENSIONS[aspectRatio] || ASPECT_DIMENSIONS['9:16'];
  const outDir = resolveMediaOutputDir(options.outputDir);
  const slug = crypto.randomBytes(5).toString('hex');
  const outPath = path.join(outDir, `sheet_${dims.label}_${Date.now()}_${slug}.mp4`);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-sheet-vid-'));

  try {
    const titleFile = path.join(tmpDir, 'title.txt');
    const bodyFile = path.join(tmpDir, 'body.txt');
    const footerFile = path.join(tmpDir, 'footer.txt');

    const maxCharsTitle = aspectRatio === '16:9' ? 42 : 26;
    const maxCharsBody = aspectRatio === '16:9' ? 56 : 34;

    fs.writeFileSync(titleFile, wrapLines(brief.title || 'Deep Research Brief', maxCharsTitle), 'utf8');
    const bodyText = (brief.keyTakeaways || []).slice(0, 3).map((t, i) => `${i + 1}. ${t}`).join('\n\n') || brief.summary || '';
    fs.writeFileSync(bodyFile, wrapLines(bodyText, maxCharsBody), 'utf8');
    fs.writeFileSync(footerFile, `Source: ${brief.domain || 'Verified Research'}`, 'utf8');

    const durationSec = Math.max(8, Math.min(30, Number(options.durationSec) || 12));
    const titleSize = aspectRatio === '16:9' ? 52 : 56;
    const bodySize = aspectRatio === '16:9' ? 32 : 34;
    const footerSize = 24;

    const fontFile = resolveSystemFontFile();
    const fontOpt = fontFile ? (`fontfile='${escapeFfmpegPathForFilter(fontFile)}':`) : '';
    const vfParts = [
      `drawbox=x=0:y=0:w=${dims.width}:h=${Math.round(dims.height * 0.12)}:color=0x0f172a@0.95:t=fill`,
      `drawbox=x=60:y=${Math.round(dims.height * 0.34)}:w=${dims.width - 120}:h=4:color=0x38bdf8@0.9:t=fill`,
    ];
    if (fontFile) {
      vfParts.push(
        `drawtext=${fontOpt}textfile='${escapeFfmpegPathForFilter(titleFile)}':fontcolor=white:fontsize=${titleSize}:x=(w-text_w)/2:y=${Math.round(dims.height * 0.16)}:line_spacing=12`,
        `drawtext=${fontOpt}textfile='${escapeFfmpegPathForFilter(bodyFile)}':fontcolor=0xe2e8f0:fontsize=${bodySize}:x=80:y=${Math.round(dims.height * 0.40)}:line_spacing=14`,
        `drawtext=${fontOpt}textfile='${escapeFfmpegPathForFilter(footerFile)}':fontcolor=0x38bdf8:fontsize=${footerSize}:x=(w-text_w)/2:y=${Math.round(dims.height * 0.88)}`
      );
    }
    const vf = vfParts.join(',');

    const args = [
      '-y',
      '-f', 'lavfi', '-i', `color=c=0x0b1120:s=${dims.width}x${dims.height}:d=${durationSec}:r=30`,
      '-f', 'lavfi', '-i', `sine=frequency=220:sample_rate=44100:duration=${durationSec}`,
      '-vf', vf,
      '-af', 'volume=0.04,afade=t=in:st=0:d=1,afade=t=out:st=' + (durationSec - 1) + ':d=1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      '-shortest',
      outPath,
    ];

    const execFn = options.execFile || execFileAsync;
    await execFn('ffmpeg', args, { timeout: 60000 });
    const stat = fs.existsSync(outPath) ? fs.statSync(outPath) : { size: 0 };
    return {
      success: true,
      aspectRatio,
      width: dims.width,
      height: dims.height,
      durationSec,
      videoPath: outPath,
      fileSizeBytes: stat.size,
    };
  } catch (err) {
    return {
      success: false,
      aspectRatio,
      width: dims.width,
      height: dims.height,
      error: err.message,
      videoPath: null,
    };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

async function renderResearchVideos(brief, aspectRatio = '9:16', options = {}) {
  if (typeof options.customVideoRenderer === 'function') {
    return options.customVideoRenderer(brief, aspectRatio, options);
  }
  const ratios = aspectRatio === 'both' ? ['9:16', '16:9'] : [VALID_ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : '9:16'];
  const rendered = [];
  for (const r of ratios) {
    rendered.push(await renderSingleAspectVideo(brief, r, options));
  }
  return rendered;
}

// ---------------------------------------------------------------------------
// Store Persistence (Rules & Run History)
// ---------------------------------------------------------------------------

function loadJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(store, key, data) {
  store.setItem(key, JSON.stringify(data));
}

function listRules(store) {
  const rules = loadJson(store, STORAGE_RULES_KEY, []);
  return Array.isArray(rules) ? rules : [];
}

function saveRule(store, ruleInput) {
  if (!ruleInput || typeof ruleInput !== 'object') {
    throw new Error('Rule payload is required');
  }
  const name = String(ruleInput.name || '').trim();
  if (!name) throw new Error('Rule name is required');

  const sourceType = ['google_sheet', 'excel_upload', 'csv_upload', 'excel_path'].includes(ruleInput.sourceType)
    ? ruleInput.sourceType
    : 'google_sheet';

  if (sourceType === 'google_sheet') {
    const check = validateSafeHttpUrl(ruleInput.sheetUrl);
    if (!check.ok) throw new Error(`Invalid Google Sheet URL: ${check.error}`);
  } else if (sourceType === 'excel_path') {
    if (!ruleInput.filePath) throw new Error('Excel/CSV file path is required');
  } else if (!ruleInput.fileBase64 && !ruleInput.id) {
    throw new Error('Uploaded spreadsheet file is required');
  }

  const frequency = VALID_FREQUENCIES.has(ruleInput.frequency) ? ruleInput.frequency : 'daily';
  const linksPerRun = Math.max(1, Math.min(50, Number(ruleInput.linksPerRun) || 3));
  const outputMode = VALID_OUTPUT_MODES.has(ruleInput.outputMode) ? ruleInput.outputMode : 'content_and_video';
  const videoAspectRatio = VALID_ASPECT_RATIOS.has(ruleInput.videoAspectRatio) ? ruleInput.videoAspectRatio : '9:16';

  const rules = listRules(store);
  const existingIdx = ruleInput.id ? rules.findIndex((r) => r.id === ruleInput.id) : -1;
  const existing = existingIdx >= 0 ? rules[existingIdx] : null;
  const nowIso = new Date().toISOString();

  const rule = {
    id: existing?.id || `sheet_rule_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name,
    enabled: ruleInput.enabled !== undefined ? Boolean(ruleInput.enabled) : (existing ? existing.enabled : true),
    campaignId: ruleInput.campaignId || existing?.campaignId || store.getItem('activeCampaignId') || 'default',
    sourceType,
    sheetUrl: ruleInput.sheetUrl !== undefined ? String(ruleInput.sheetUrl || '').trim() : (existing?.sheetUrl || ''),
    filePath: ruleInput.filePath !== undefined ? String(ruleInput.filePath || '').trim() : (existing?.filePath || ''),
    fileName: ruleInput.fileName !== undefined ? String(ruleInput.fileName || '').trim() : (existing?.fileName || ''),
    fileBase64: ruleInput.fileBase64 !== undefined ? ruleInput.fileBase64 : (existing?.fileBase64 || ''),
    sheetTab: ruleInput.sheetTab !== undefined ? String(ruleInput.sheetTab || '').trim() : (existing?.sheetTab || ''),
    urlColumn: ruleInput.urlColumn !== undefined ? String(ruleInput.urlColumn || '').trim() : (existing?.urlColumn || ''),
    titleColumn: ruleInput.titleColumn !== undefined ? String(ruleInput.titleColumn || '').trim() : (existing?.titleColumn || ''),
    notesColumn: ruleInput.notesColumn !== undefined ? String(ruleInput.notesColumn || '').trim() : (existing?.notesColumn || ''),
    frequency,
    linksPerRun,
    outputMode,
    videoAspectRatio,
    brandTone: String(ruleInput.brandTone || existing?.brandTone || 'authoritative and engaging').trim(),
    postTime: String(ruleInput.postTime || existing?.postTime || '09:00').trim(),
    timezone: String(ruleInput.timezone || existing?.timezone || 'local').trim(),
    staggerMinutes: Math.max(0, Math.min(1440, Number(ruleInput.staggerMinutes ?? existing?.staggerMinutes ?? 60) || 0)),
    publishImmediately: ruleInput.publishImmediately !== undefined ? Boolean(ruleInput.publishImmediately) : Boolean(existing?.publishImmediately),
    targetAccounts: Array.isArray(ruleInput.targetAccounts) ? ruleInput.targetAccounts : (existing?.targetAccounts || []),
    facebookPlacement: normalizeFacebookPlacement({ facebookPlacement: ruleInput.facebookPlacement ?? existing?.facebookPlacement, alsoPostToStory: ruleInput.alsoPostToStory ?? existing?.alsoPostToStory }),
    facebookTarget: normalizeFacebookTarget({ facebookTarget: ruleInput.facebookTarget ?? existing?.facebookTarget }) || 'page',
    brandGroupId: ruleInput.brandGroupId !== undefined ? (ruleInput.brandGroupId || null) : (existing?.brandGroupId || null),
    processedLinks: existing?.processedLinks || {},
    lastRunAt: existing?.lastRunAt || null,
    nextRunAt: ruleInput.nextRunAt || existing?.nextRunAt || computeNextRunAt(frequency, new Date()),
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  // Preserve the link back to a Trending/Keyword feed (set by trending-feed-connect-content)
  if (existing?.linkedTrendingFeedId) rule.linkedTrendingFeedId = existing.linkedTrendingFeedId;
  if (existing?.googleAccessToken && sourceType === 'google_sheet' && ruleInput.googleAccessToken === undefined) {
    rule.googleAccessToken = existing.googleAccessToken;
  } else if (sourceType === 'google_sheet' && ruleInput.googleAccessToken) {
    rule.googleAccessToken = String(ruleInput.googleAccessToken);
  }

  if (existingIdx >= 0) rules[existingIdx] = rule;
  else rules.unshift(rule);
  saveJson(store, STORAGE_RULES_KEY, rules);
  return rule;
}

function deleteRule(store, ruleId) {
  const rules = listRules(store);
  const filtered = rules.filter((r) => r.id !== ruleId);
  saveJson(store, STORAGE_RULES_KEY, filtered);
  return { deleted: filtered.length < rules.length, remaining: filtered.length };
}

function toggleRule(store, ruleId, enabled) {
  const rules = listRules(store);
  const rule = rules.find((r) => r.id === ruleId);
  if (!rule) throw new Error(`Rule not found: ${ruleId}`);
  rule.enabled = enabled !== undefined ? Boolean(enabled) : !rule.enabled;
  rule.updatedAt = new Date().toISOString();
  if (rule.enabled && !rule.nextRunAt) {
    rule.nextRunAt = computeNextRunAt(rule.frequency, new Date());
  }
  saveJson(store, STORAGE_RULES_KEY, rules);
  return rule;
}

function resetProcessedLinks(store, ruleId) {
  const rules = listRules(store);
  const rule = rules.find((r) => r.id === ruleId);
  if (!rule) throw new Error(`Rule not found: ${ruleId}`);
  rule.processedLinks = {};
  rule.updatedAt = new Date().toISOString();
  saveJson(store, STORAGE_RULES_KEY, rules);
  return rule;
}

function getRunHistory(store, ruleId) {
  const all = loadJson(store, STORAGE_HISTORY_KEY, []);
  if (!Array.isArray(all)) return [];
  return ruleId ? all.filter((h) => h.ruleId === ruleId) : all;
}

function appendRunHistory(store, entry) {
  const all = loadJson(store, STORAGE_HISTORY_KEY, []);
  const list = Array.isArray(all) ? all : [];
  list.unshift(entry);
  saveJson(store, STORAGE_HISTORY_KEY, list.slice(0, MAX_HISTORY_ENTRIES));
}

// ---------------------------------------------------------------------------
// Target Account Resolution & Scheduling Execution
// ---------------------------------------------------------------------------

function resolveTargetAccounts(store, rule) {
  const campaignId = rule.campaignId || store.getItem('activeCampaignId') || 'default';
  const linked = loadJson(store, `linkedAccounts_${campaignId}`, []);
  const targets = [];
  const seen = new Set();

  const addTarget = (acc) => {
    if (!acc) return;
    const accountId = String(acc.accountId || acc.id || '');
    const platform = String(acc.platform || '').trim();
    if (!platform) return;
    const key = `${platform.toLowerCase()}:${accountId}`;
    if (seen.has(key)) return;
    seen.add(key);
    targets.push({ accountId: accountId || null, platform, label: acc.name || acc.username || platform });
  };

  if (Array.isArray(rule.targetAccounts)) {
    for (const t of rule.targetAccounts) {
      if (typeof t === 'string') {
        const match = linked.find((a) => String(a.id) === t);
        if (match) addTarget(match);
      } else {
        addTarget(t);
      }
    }
  }

  if (rule.brandGroupId) {
    const groups = loadJson(store, 'brandGroups', []);
    const group = Array.isArray(groups) ? groups.find((g) => g.id === rule.brandGroupId) : null;
    if (group && Array.isArray(group.accountIds)) {
      for (const accId of group.accountIds) {
        const match = linked.find((a) => String(a.id) === String(accId));
        if (match) addTarget(match);
      }
    }
  }

  return targets;
}

function selectPlatformCopy(brief, platform) {
  const p = String(platform || '').toLowerCase();
  const posts = brief.socialPosts || {};
  if (p.includes('twitter') || p === 'x') return posts.twitter || posts.default;
  if (p.includes('linkedin')) return posts.linkedin || posts.default;
  if (p.includes('instagram')) return posts.instagram || posts.default;
  if (p.includes('facebook')) return posts.facebook || posts.default;
  if (p.includes('youtube')) return posts.youtube || posts.default;
  return posts.default || brief.summary || brief.title;
}

async function runRuleNow(store, ruleId, deps = {}) {
  if (activeRuleRuns.has(ruleId)) {
    return { success: false, error: 'This spreadsheet rule is already running. Please wait for it to finish.' };
  }
  activeRuleRuns.add(ruleId);
  try {
    return await executeRuleRun(store, ruleId, deps);
  } finally {
    activeRuleRuns.delete(ruleId);
  }
}

async function executeRuleRun(store, ruleId, deps = {}) {
  const rules = listRules(store);
  const rule = rules.find((r) => r.id === ruleId);
  if (!rule) throw new Error(`Spreadsheet automation rule not found: ${ruleId}`);

  const startedAt = new Date();
  // Private Google Sheets linked from a Trending/Keyword feed: fall back to the feed's stored token.
  let sourceForFetch = rule;
  if (rule.sourceType === 'google_sheet' && !rule.googleAccessToken && !rule.googleApiKey && rule.linkedTrendingFeedId) {
    try {
      const linkedFeed = loadJson(store, 'trendingSheetFeed_feeds', []).find((f) => f && f.id === rule.linkedTrendingFeedId);
      if (linkedFeed?.googleAccessToken) sourceForFetch = { ...rule, googleAccessToken: linkedFeed.googleAccessToken };
    } catch { /* ignore */ }
  }
  const sourceResult = await fetchLinksFromSource(sourceForFetch, deps);
  const processedMap = rule.processedLinks || {};

  const unprocessed = sourceResult.links.filter((l) => !processedMap[l.normalizedUrl]);
  const batch = unprocessed.slice(0, Math.max(1, Number(rule.linksPerRun) || 3));

  const targets = resolveTargetAccounts(store, rule);
  const scheduleTimes = computePostScheduleTimes(batch.length, {
    postTime: rule.postTime,
    timezone: rule.timezone,
    staggerMinutes: rule.staggerMinutes,
    publishImmediately: rule.publishImmediately,
    now: startedAt,
  });

  const scheduledStore = loadJson(store, 'scheduled_posts', []);
  const results = [];
  const errors = [];

  for (let i = 0; i < batch.length; i += 1) {
    const linkItem = batch[i];
    const slotIso = scheduleTimes[i];
    try {
      const brief = await deepResearchLink(linkItem, {
        httpGet: deps.httpGet,
        generateAI: deps.generateAI,
        brandTone: rule.brandTone,
      });

      let videos = [];
      if (rule.outputMode === 'video_only' || rule.outputMode === 'content_and_video') {
        videos = await renderResearchVideos(brief, rule.videoAspectRatio, {
          outputDir: deps.outputDir,
          execFile: deps.execFile,
          customVideoRenderer: deps.customVideoRenderer,
        });
      }

      const successfulVideos = videos.filter((v) => v.success && v.videoPath);
      const createdPosts = [];
      const effectiveTargets = targets.length > 0
        ? targets
        : [{ accountId: null, platform: 'Draft', label: 'Draft Queue' }];

      for (const target of effectiveTargets) {
        const mediaVariants = successfulVideos.length > 0 ? successfulVideos : [null];
        for (const vid of mediaVariants) {
          const isFbTarget = isFacebookPlatform(target.platform);
          const postRecord = {
            id: `sched_sheet_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            campaignId: rule.campaignId || store.getItem('activeCampaignId') || 'default',
            platform: target.platform,
            accountId: target.accountId,
            title: brief.title,
            content: selectPlatformCopy(brief, target.platform),
            mediaUrl: vid ? vid.videoPath : (brief.ogImage || null),
            videoPath: vid ? vid.videoPath : null,
            hasMedia: Boolean(vid || brief.ogImage),
            isVideo: Boolean(vid),
            aspectRatio: vid ? vid.aspectRatio : null,
            timestamp: slotIso,
            scheduleTime: slotIso,
            dateIndex: new Date(slotIso).getDate(),
            status: target.platform === 'Draft' ? 'draft' : 'scheduled',
            contentType: vid ? 'video' : 'post',
            brandGroupId: rule.brandGroupId || null,
            sourceRuleId: rule.id,
            sourceUrl: linkItem.url,
            createdAt: new Date().toISOString(),
          };

          if (rule.publishImmediately && target.platform !== 'Draft' && typeof deps.publishPost === 'function') {
            try {
              const pubRes = await deps.publishPost(postRecord);
              postRecord.status = pubRes?.success ? 'published' : 'failed';
              postRecord.publishedAt = pubRes?.success ? new Date().toISOString() : null;
              postRecord.publishError = pubRes?.success ? null : (pubRes?.error || 'Publish failed');
            } catch (pubErr) {
              postRecord.status = 'failed';
              postRecord.publishError = pubErr.message;
            }
          }

          scheduledStore.push(postRecord);
          createdPosts.push(postRecord);
        }
      }

      processedMap[linkItem.normalizedUrl] = {
        url: linkItem.url,
        rowHash: linkItem.rowHash,
        processedAt: new Date().toISOString(),
        title: brief.title,
        postIds: createdPosts.map((p) => p.id),
        videoPaths: successfulVideos.map((v) => v.videoPath),
      };

      results.push({
        url: linkItem.url,
        title: brief.title,
        summary: brief.summary,
        keyTakeaways: brief.keyTakeaways,
        scheduledFor: slotIso,
        videos: videos.map((v) => ({ aspectRatio: v.aspectRatio, success: v.success, videoPath: v.videoPath, error: v.error || null })),
        postsCreated: createdPosts.length,
        postIds: createdPosts.map((p) => p.id),
      });
    } catch (err) {
      errors.push({ url: linkItem.url, error: err.message });
    }
  }

  saveJson(store, 'scheduled_posts', scheduledStore);

  rule.processedLinks = processedMap;
  rule.lastRunAt = startedAt.toISOString();
  rule.nextRunAt = computeNextRunAt(rule.frequency, startedAt);
  rule.updatedAt = new Date().toISOString();
  saveJson(store, STORAGE_RULES_KEY, rules);

  const historyEntry = {
    id: `sheet_run_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ruleId: rule.id,
    ruleName: rule.name,
    startedAt: startedAt.toISOString(),
    completedAt: new Date().toISOString(),
    totalLinksInSheet: sourceResult.links.length,
    unprocessedAvailable: unprocessed.length,
    linksPulled: batch.length,
    postsCreated: results.reduce((acc, r) => acc + r.postsCreated, 0),
    results,
    errors,
  };
  appendRunHistory(store, historyEntry);

  return { success: true, run: historyEntry, rule };
}

async function runDueRules(store, deps = {}) {
  const now = deps.now instanceof Date ? deps.now : new Date();
  const rules = listRules(store);
  const due = rules.filter((r) => isRuleDue(r, now));
  const executed = [];
  for (const rule of due) {
    try {
      const res = await runRuleNow(store, rule.id, deps);
      executed.push({ ruleId: rule.id, success: true, linksPulled: res.run.linksPulled, postsCreated: res.run.postsCreated });
    } catch (err) {
      executed.push({ ruleId: rule.id, success: false, error: err.message });
    }
  }
  return { checked: rules.length, due: due.length, executed };
}

module.exports = {
  validateSafeHttpUrl,
  safeHttpGet,
  normalizeUrlForDedup,
  normalizeGoogleSheetUrl,
  parseCsvText,
  parseXlsxBuffer,
  parseSpreadsheetBuffer,
  extractLinksFromRows,
  fetchLinksFromSource,
  computeNextRunAt,
  isRuleDue,
  computePostScheduleTimes,
  extractArticleFromHtml,
  deepResearchLink,
  resolveSystemFontFile,
  renderResearchVideos,
  listRules,
  saveRule,
  deleteRule,
  toggleRule,
  resetProcessedLinks,
  getRunHistory,
  runRuleNow,
  runDueRules,
};
