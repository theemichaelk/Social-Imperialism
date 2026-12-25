'use strict';

/**
 * Viral Format Deconstructor — source ingest.
 * Accepts { kind: 'upload', mimeType, bytesBase64, fileName } or { kind: 'url', url, captionText? }.
 * Validates magic bytes, MIME allowlist, 15 MB size cap, 8000x8000 pixel cap, JSON depth <= 8.
 * URL path: assertPublicHttpUrl -> DNS public-address check -> fetch with per-hop redirect
 * re-validation (max 3), 10 s timeout, size caps; parses Open Graph / JSON-LD / oEmbed hints.
 * Login walls / blocks return { status: 'needs_upload', reason }.
 * Stored sources are EXIF/GPS stripped and named with safe names.
 */
const dns = require('dns');
const net = require('net');
const cs = require('../commandoStore');

const { createHttpError } = cs;

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_HTML_BYTES = 3 * 1024 * 1024;
const MAX_PIXELS_SIDE = 8000;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 10000;
const MAX_JSON_DEPTH = 8;
const ALLOWED_MIME = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/heic']);

function assertDepth(payload) {
  cs.assertCommandoPayloadDepth(payload, MAX_JSON_DEPTH);
}

function ipv4Parts(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((n) => n >= 0 && n <= 255) ? p : null;
}
function isNonPublicIpv4(p) {
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19 || b === 51)) return true;
  if (a === 203 && b === 0 && p[2] === 113) return true;
  return false;
}
function expandIpv6(host) {
  let h = String(host).toLowerCase().replace(/^\[|\]$/g, '');
  const zone = h.indexOf('%');
  if (zone >= 0) h = h.slice(0, zone);
  const dotted = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(h);
  if (dotted) {
    const p = ipv4Parts(dotted[1]);
    if (!p) return null;
    h = h.slice(0, -dotted[1].length) + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = h.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (fill < 0) return null;
  const groups = [...left, ...Array(fill).fill('0'), ...right];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}
function isNonPublicIpv6(groups) {
  const g = groups;
  const tail = (i) => [g[i] >> 8, g[i] & 255, g[i + 1] >> 8, g[i + 1] & 255];
  if (g.every((x) => x === 0)) return true;
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true;
  if ((g[0] & 0xfe00) === 0xfc00) return true;
  if ((g[0] & 0xffc0) === 0xfe80) return true;
  if ((g[0] & 0xff00) === 0xff00) return true;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isNonPublicIpv4(tail(6));
  if (g.slice(0, 6).every((x) => x === 0)) return isNonPublicIpv4(tail(6));
  if (g[0] === 0x64 && g[1] === 0xff9b) return isNonPublicIpv4(tail(6));
  if (g[0] === 0x2002) return isNonPublicIpv4([g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255]);
  if (g[0] === 0x2001 && g[1] === 0x0000) return true;
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;
  if (g[0] === 0x0100 && g.slice(1, 4).every((x) => x === 0)) return true;
  return false;
}
function isPublicAddress(addr) {
  const a = String(addr || '').replace(/^\[|\]$/g, '');
  if (net.isIP(a) === 4) return !isNonPublicIpv4(ipv4Parts(a));
  if (net.isIP(a) === 6 || a.includes(':')) {
    const g = expandIpv6(a);
    return Boolean(g) && !isNonPublicIpv6(g);
  }
  return false;
}

function assertPublicHttpUrl(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch (_) {
    throw createHttpError(400, 'INVALID_URL', 'Source URL must be a valid http(s) URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw createHttpError(400, 'URL_SCHEME_BLOCKED', 'Only public http(s) URLs are allowed');
  }
  if (u.username || u.password) {
    throw createHttpError(400, 'URL_CREDENTIALS_BLOCKED', 'URLs containing credentials are not allowed');
  }
  if (u.port && u.port !== '80' && u.port !== '443') {
    throw createHttpError(400, 'URL_PORT_BLOCKED', 'Only standard ports 80 and 443 are allowed');
  }
  let host = u.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) throw createHttpError(400, 'INVALID_URL', 'Source URL has no host');
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  const blocked = () => { throw createHttpError(400, 'URL_NOT_PUBLIC', 'Private, loopback, link-local, metadata and internal hosts are not allowed'); };
  if (bare === 'localhost' || bare.endsWith('.localhost')) blocked();
  if (/\.(local|internal|localhost|lan|home|corp|intranet)$/.test(bare)) blocked();
  if (bare === 'metadata' || bare === 'metadata.google.internal') blocked();
  const v4 = ipv4Parts(bare);
  if (v4) { if (isNonPublicIpv4(v4)) blocked(); return u; }
  if (bare.includes(':')) {
    const g = expandIpv6(bare);
    if (!g || isNonPublicIpv6(g)) blocked();
    return u;
  }
  if (!bare.includes('.')) blocked();
  if (/^[\d.]+$/.test(bare)) blocked();
  if (/^(0x[0-9a-f]+|\d+)$/.test(bare)) blocked();
  return u;
}

async function defaultLookup(host) {
  const res = await dns.promises.lookup(host, { all: true, verbatim: true });
  return res.map((r) => r.address);
}

async function assertResolvesPublic(u, lookup = defaultLookup) {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) throw createHttpError(400, 'URL_NOT_PUBLIC', 'Host address is not public');
    return [host];
  }
  let addrs;
  try { addrs = await lookup(host); } catch (_) {
    throw createHttpError(400, 'URL_DNS_FAILED', 'Host could not be resolved');
  }
  if (!addrs || !addrs.length) throw createHttpError(400, 'URL_DNS_FAILED', 'Host could not be resolved');
  for (const a of addrs) {
    if (!isPublicAddress(a)) throw createHttpError(400, 'URL_NOT_PUBLIC', 'Host resolves to a non-public address');
  }
  return addrs;
}

async function readBodyCapped(res, cap) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) {
        try { await reader.cancel(); } catch (_) {}
        throw createHttpError(413, 'SOURCE_TOO_LARGE', 'Remote content exceeds the size cap');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  const ab = await res.arrayBuffer();
  const buf = Buffer.from(ab);
  if (buf.length > cap) throw createHttpError(413, 'SOURCE_TOO_LARGE', 'Remote content exceeds the size cap');
  return buf;
}

async function safeFetch(rawUrl, opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const lookup = opts.lookup || defaultLookup;
  let current = assertPublicHttpUrl(rawUrl);
  const hops = [];
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await assertResolvesPublic(current, lookup);
    hops.push(cs.redactCommando(current.toString()));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || FETCH_TIMEOUT_MS);
    let res;
    try {
      res = await fetchImpl(current.toString(), {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'user-agent': 'SocialImperialism-ViralFormatStudio/1.0', accept: 'text/html,image/*;q=0.9,*/*;q=0.5' },
      });
    } catch (err) {
      clearTimeout(timer);
      throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'Could not fetch the source URL');
    }
    try {
      const status = res.status;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const loc = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
        if (!loc) throw createHttpError(502, 'SOURCE_FETCH_FAILED', 'Redirect without a location');
        if (i === MAX_REDIRECTS) throw createHttpError(400, 'TOO_MANY_REDIRECTS', 'Too many redirects');
        let next;
        try { next = new URL(loc, current).toString(); } catch (_) { throw createHttpError(400, 'INVALID_URL', 'Invalid redirect target'); }
        current = assertPublicHttpUrl(next);
        continue;
      }
      const ctype = String((res.headers && res.headers.get && res.headers.get('content-type')) || '').toLowerCase();
      const cap = ctype.startsWith('image/') ? MAX_IMAGE_BYTES : MAX_HTML_BYTES;
      const body = await readBodyCapped(res, cap);
      return { status, contentType: ctype, body, finalUrl: current.toString(), hops };
    } finally {
      clearTimeout(timer);
    }
  }
  throw createHttpError(400, 'TOO_MANY_REDIRECTS', 'Too many redirects');
}

function sniffMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const boxLen = Math.min(buf.readUInt32BE(0) || 0, buf.length);
    const brands = [buf.toString('ascii', 8, 12)];
    for (let o = 16; o + 4 <= boxLen; o += 4) brands.push(buf.toString('ascii', o, o + 4));
    if (brands.some((b) => ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(b))) return 'image/heic';
  }
  return null;
}

function pngInfo(buf) {
  if (buf.length < 24) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function jpegInfo(buf) {
  let o = 2;
  while (o + 9 < buf.length) {
    if (buf[o] !== 0xff) { o++; continue; }
    const marker = buf[o + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { o += 2; continue; }
    const len = buf.readUInt16BE(o + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(o + 5), width: buf.readUInt16BE(o + 7) };
    }
    if (marker === 0xda) break;
    o += 2 + len;
  }
  return null;
}
function webpInfo(buf) {
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && buf.length >= 30) return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  if (chunk === 'VP8 ' && buf.length >= 30) return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L' && buf.length >= 25) {
    const b = buf.readUInt32LE(21);
    return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
  }
  return null;
}
function heicInfo(buf) {
  const idx = buf.indexOf(Buffer.from('ispe', 'ascii'));
  if (idx < 0 || idx + 16 > buf.length) return null;
  return { width: buf.readUInt32BE(idx + 8), height: buf.readUInt32BE(idx + 12) };
}
function imageDimensions(buf, mime) {
  try {
    if (mime === 'image/png') return pngInfo(buf);
    if (mime === 'image/jpeg') return jpegInfo(buf);
    if (mime === 'image/webp') return webpInfo(buf);
    if (mime === 'image/heic') return heicInfo(buf);
  } catch (_) { return null; }
  return null;
}

function stripMetadata(buf, mime) {
  if (mime === 'image/jpeg') {
    const out = [buf.subarray(0, 2)];
    let o = 2;
    while (o + 4 <= buf.length) {
      if (buf[o] !== 0xff) { out.push(buf.subarray(o)); break; }
      const marker = buf[o + 1];
      if (marker === 0xda) { out.push(buf.subarray(o)); break; }
      const len = buf.readUInt16BE(o + 2);
      if (len < 2) break;
      const seg = buf.subarray(o, o + 2 + len);
      if (![0xe1, 0xed, 0xfe].includes(marker)) out.push(seg);
      o += 2 + len;
    }
    return Buffer.concat(out);
  }
  if (mime === 'image/png') {
    const out = [buf.subarray(0, 8)];
    let o = 8;
    while (o + 12 <= buf.length) {
      const len = buf.readUInt32BE(o);
      const type = buf.toString('ascii', o + 4, o + 8);
      const end = o + 12 + len;
      if (end > buf.length) break;
      if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) out.push(buf.subarray(o, end));
      o = end;
      if (type === 'IEND') break;
    }
    return Buffer.concat(out);
  }
  if (mime === 'image/webp') {
    const chunks = [];
    let o = 12;
    while (o + 8 <= buf.length) {
      const fourcc = buf.toString('ascii', o, o + 4);
      const len = buf.readUInt32LE(o + 4);
      const padded = len + (len % 2);
      const end = Math.min(buf.length, o + 8 + padded);
      if (fourcc !== 'EXIF' && fourcc !== 'XMP ') chunks.push(buf.subarray(o, end));
      o = end;
    }
    const body = Buffer.concat(chunks);
    const head = Buffer.alloc(12);
    head.write('RIFF', 0, 'ascii');
    head.writeUInt32LE(body.length + 4, 4);
    head.write('WEBP', 8, 'ascii');
    const out = Buffer.concat([head, body]);
    if (out.toString('ascii', 12, 16) === 'VP8X' && out.length > 20) out[20] = out[20] & ~0x0c;
    return out;
  }
  return buf;
}

function extFor(mime) {
  return { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/heic': 'heic' }[mime] || 'bin';
}

function validateImageBytes(buf, declaredMime) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw createHttpError(400, 'EMPTY_IMAGE', 'Image data is empty');
  if (buf.length > MAX_IMAGE_BYTES) throw createHttpError(413, 'IMAGE_TOO_LARGE', 'Image exceeds the 15 MB limit');
  const mime = sniffMime(buf);
  if (!mime || !ALLOWED_MIME.includes(mime)) {
    throw createHttpError(415, 'UNSUPPORTED_IMAGE', 'Image content must be PNG, JPEG, WebP or HEIC (magic-byte check failed)');
  }
  if (declaredMime) {
    const d = String(declaredMime).toLowerCase().split(';')[0].trim();
    const norm = d === 'image/jpg' ? 'image/jpeg' : (d === 'image/heif' ? 'image/heic' : d);
    if (norm && norm !== 'application/octet-stream' && norm !== mime) {
      throw createHttpError(415, 'MIME_MISMATCH', 'Declared MIME type does not match the image content');
    }
  }
  const dims = imageDimensions(buf, mime);
  if (dims && (dims.width > MAX_PIXELS_SIDE || dims.height > MAX_PIXELS_SIDE || dims.width < 1 || dims.height < 1)) {
    throw createHttpError(413, 'IMAGE_DIMENSIONS_REJECTED', 'Image dimensions exceed 8000x8000 or are invalid');
  }
  const clean = stripMetadata(buf, mime);
  return { mime, width: dims ? dims.width : null, height: dims ? dims.height : null, bytes: clean, originalBytes: buf.length, metadataStripped: clean.length !== buf.length };
}

function decodeBase64(s) {
  const str = String(s || '');
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(str);
  const b64 = (m ? m[2] : str).replace(/\s+/g, '');
  if (!b64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw createHttpError(400, 'INVALID_BASE64', 'bytesBase64 is not valid base64');
  if (b64.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8) throw createHttpError(413, 'IMAGE_TOO_LARGE', 'Image exceeds the 15 MB limit');
  return { buffer: Buffer.from(b64, 'base64'), dataMime: m ? m[1] : null };
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch (_) { return ''; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (_) { return ''; } });
}
function metaContent(html, prop) {
  const esc = prop.replace(/[.*+?^\u0024{}()|[\]\\]/g, '\\$&');
  const re = new RegExp('<meta[^>]+(?:property|name)=["\']' + esc + '["\'][^>]*>', 'i');
  const m = re.exec(html);
  if (!m) {
    const re2 = new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + esc + '["\'][^>]*>', 'i');
    const m2 = re2.exec(html);
    return m2 ? decodeEntities(m2[1]).trim() : null;
  }
  const c = /content=["']([^"']*)["']/i.exec(m[0]);
  return c ? decodeEntities(c[1]).trim() : null;
}
function parsePostHtml(html) {
  const out = { images: [], caption: null, author: null, title: null, counts: {}, oembed: null };
  for (const p of ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image']) {
    const v = metaContent(html, p);
    if (v && !out.images.includes(v)) out.images.push(v);
  }
  out.caption = metaContent(html, 'og:description') || metaContent(html, 'description') || metaContent(html, 'twitter:description');
  out.title = metaContent(html, 'og:title');
  if (!out.title) {
    const t = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
    if (t) out.title = decodeEntities(t[1]).trim();
  }
  out.author = metaContent(html, 'author') || metaContent(html, 'article:author');
  const ld = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ld.exec(html))) {
    try {
      const data = JSON.parse(m[1].trim());
      const nodes = Array.isArray(data) ? data : (Array.isArray(data['@graph']) ? data['@graph'] : [data]);
      for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;
        let img = n.image;
        if (img && typeof img === 'object') img = Array.isArray(img) ? (img[0] && (img[0].url || img[0])) : img.url;
        if (img && typeof img === 'string' && !out.images.includes(img)) out.images.push(img);
        if (!out.caption && (n.caption || n.articleBody || n.description)) out.caption = String(n.caption || n.articleBody || n.description);
        if (!out.author && n.author) out.author = typeof n.author === 'string' ? n.author : (n.author.name || null);
        const stats = Array.isArray(n.interactionStatistic) ? n.interactionStatistic : (n.interactionStatistic ? [n.interactionStatistic] : []);
        for (const s of stats) {
          const t = String((s.interactionType && (s.interactionType['@type'] || s.interactionType)) || '').toLowerCase();
          if (s.userInteractionCount != null) {
            if (t.includes('like')) out.counts.likes = Number(s.userInteractionCount);
            else if (t.includes('comment')) out.counts.comments = Number(s.userInteractionCount);
            else if (t.includes('share')) out.counts.shares = Number(s.userInteractionCount);
          }
        }
        if (n.commentCount != null && out.counts.comments == null) out.counts.comments = Number(n.commentCount);
      }
    } catch (_) { /* malformed JSON-LD ignored; fetched text is data only */ }
  }
  const oe = /<link[^>]+type=["']application\/json\+oembed["'][^>]+href=["']([^"']+)["']/i.exec(html);
  if (oe) out.oembed = decodeEntities(oe[1]);
  return out;
}
function looksLikeLoginWall(status, html) {
  if (status === 401 || status === 403 || status === 429) return true;
  const h = String(html || '').slice(0, 200000).toLowerCase();
  const loginHints = /(log in to continue|login to continue|sign in to continue|you must log in|please log in|login_form|id="loginform"|checkpoint|captcha|are you a robot|unusual traffic)/;
  const hasOg = /property=["']og:image/.test(h);
  return loginHints.test(h) && !hasOg;
}

function safeFileName(name, fallback) {
  const base = String(name || fallback || 'source').split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 80);
  return base || fallback || 'source';
}

function ingestUpload(input = {}) {
  assertDepth(input);
  let buf;
  let declared = input.mimeType || null;
  if (input.bytes && Buffer.isBuffer(input.bytes)) buf = input.bytes;
  else {
    const d = decodeBase64(input.bytesBase64);
    buf = d.buffer;
    declared = declared || d.dataMime;
  }
  const image = validateImageBytes(buf, declared);
  return {
    status: 'ingested',
    sourceKind: 'upload',
    image,
    caption: cs.redactCommando(String(input.captionText || input.caption || '')).slice(0, 5000),
    fileName: safeFileName(input.fileName, 'source.' + extFor(image.mime)),
    sourceUrl: null,
    meta: {},
  };
}

async function ingestUrl(input = {}, runtime = {}) {
  assertDepth(input);
  const url = String(input.url || '');
  assertPublicHttpUrl(url);
  const captionOverride = cs.redactCommando(String(input.captionText || '')).slice(0, 5000);
  let page;
  try {
    page = await safeFetch(url, runtime);
  } catch (err) {
    if (err && err.status === 502) return { status: 'needs_upload', reason: 'fetch_failed', sourceUrl: cs.redactCommando(url) };
    throw err;
  }
  const record = { sourceUrl: cs.redactCommando(url), finalUrl: cs.redactCommando(page.finalUrl), hops: page.hops };
  if (page.contentType.startsWith('image/') || sniffMime(page.body)) {
    if (page.status >= 400) return { status: 'needs_upload', reason: 'http_' + page.status, ...record };
    const image = validateImageBytes(page.body, page.contentType.startsWith('image/') ? page.contentType : null);
    return { status: 'ingested', sourceKind: 'url', image, caption: captionOverride, fileName: 'source.' + extFor(image.mime), ...record, meta: {} };
  }
  const html = page.body.toString('utf8');
  if (looksLikeLoginWall(page.status, html)) {
    return { status: 'needs_upload', reason: page.status >= 400 ? 'blocked_http_' + page.status : 'login_wall', ...record };
  }
  if (page.status >= 400) return { status: 'needs_upload', reason: 'http_' + page.status, ...record };
  const meta = parsePostHtml(html);
  if (!meta.images.length) return { status: 'needs_upload', reason: 'no_image_found', ...record };
  let imgUrl;
  try { imgUrl = new URL(meta.images[0], page.finalUrl).toString(); } catch (_) { return { status: 'needs_upload', reason: 'invalid_image_url', ...record }; }
  let img;
  try {
    img = await safeFetch(imgUrl, runtime);
  } catch (err) {
    if (err && err.status === 502) return { status: 'needs_upload', reason: 'image_fetch_failed', ...record };
    throw err;
  }
  if (img.status >= 400) return { status: 'needs_upload', reason: 'image_http_' + img.status, ...record };
  let image;
  try { image = validateImageBytes(img.body, img.contentType.startsWith('image/') ? img.contentType : null); } catch (_) {
    return { status: 'needs_upload', reason: 'image_invalid', ...record };
  }
  return {
    status: 'ingested',
    sourceKind: 'url',
    image,
    caption: captionOverride || cs.redactCommando(String(meta.caption || '')).slice(0, 5000),
    fileName: 'source.' + extFor(image.mime),
    ...record,
    imageUrl: cs.redactCommando(img.finalUrl),
    meta: cs.redactCommando({ title: meta.title, author: meta.author, counts: meta.counts, images: meta.images.slice(0, 5) }),
  };
}

async function ingestSource(input = {}, runtime = {}) {
  assertDepth(input);
  const kind = input.kind || (input.url ? 'url' : 'upload');
  if (kind === 'url') return ingestUrl(input, runtime);
  if (kind === 'upload') return ingestUpload(input);
  throw createHttpError(400, 'INVALID_SOURCE_KIND', "kind must be 'upload' or 'url'");
}

module.exports = {
  MAX_IMAGE_BYTES, MAX_HTML_BYTES, MAX_PIXELS_SIDE, MAX_JSON_DEPTH, ALLOWED_MIME,
  assertDepth, assertPublicHttpUrl, assertResolvesPublic, isPublicAddress, safeFetch,
  sniffMime, imageDimensions, stripMetadata, validateImageBytes, parsePostHtml, looksLikeLoginWall,
  ingestUpload, ingestUrl, ingestSource, extFor, safeFileName,
};
