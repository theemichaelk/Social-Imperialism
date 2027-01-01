'use strict';

/**
 * Studio & Workspace Settings contract + SSRF-safe URL validation + white-label helpers.
 */

const net = require('net');
const dns = require('dns');
const contract = require('./videoProjectContract');

const ASPECT_RATIOS = ['9:16', '16:9', '1:1', '4:5'];
const SILENCE_PACES = ['off', 'natural', 'tight', 'extreme'];
const RENDER_TARGETS = ['cloud', 'desktop'];
const MAX_DICTIONARY_TERMS = 50;

const DEFAULT_STUDIO_SETTINGS = Object.freeze({
  brandContext: Object.freeze({
    brandName: '',
    audience: '',
    voiceTone: '',
    offer: '',
    callToAction: '',
    notes: '',
  }),
  transcriptionDictionary: Object.freeze([]),
  videoDefaults: Object.freeze({
    aspectRatio: '9:16',
    silencePace: 'natural',
    aiDisclosureDefault: true,
    renderTarget: 'cloud',
    captionStyle: 'imperial_gold',
  }),
  timezone: 'America/Chicago',
});

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

function cleanText(v, max) {
  if (v === undefined || v === null) return '';
  return contract.sanitizeWhiteLabelText(String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim()).slice(0, max);
}

function oneOf(v, allowed, fallback) {
  return allowed.includes(v) ? v : fallback;
}

function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Normalize transcription dictionary: array of strings or { term, replacement }.
 * Dedupes case-insensitively, caps at 50 terms.
 */
function normalizeDictionary(input) {
  const list = Array.isArray(input) ? input : [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    let term = '';
    let replacement = '';
    if (typeof raw === 'string') term = raw;
    else if (isObj(raw)) { term = raw.term; replacement = raw.replacement; }
    term = cleanText(term, 80);
    replacement = cleanText(replacement, 80);
    if (!term) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ term, replacement: replacement || term });
    if (out.length >= MAX_DICTIONARY_TERMS) break;
  }
  return out;
}

function normalizeStudioSettings(input, base) {
  const b = isObj(base) ? normalizeStudioSettingsShallow(base) : JSON.parse(JSON.stringify(DEFAULT_STUDIO_SETTINGS));
  const src = isObj(input) ? input : {};
  const out = b;
  if (isObj(src.brandContext)) {
    const bc = src.brandContext;
    for (const [k, max] of [['brandName', 120], ['audience', 500], ['voiceTone', 120], ['offer', 500], ['callToAction', 200], ['notes', 2000]]) {
      if (bc[k] !== undefined) out.brandContext[k] = cleanText(bc[k], max);
    }
  }
  if (src.transcriptionDictionary !== undefined) out.transcriptionDictionary = normalizeDictionary(src.transcriptionDictionary);
  if (isObj(src.videoDefaults)) {
    const vd = src.videoDefaults;
    if (vd.aspectRatio !== undefined) out.videoDefaults.aspectRatio = oneOf(vd.aspectRatio, ASPECT_RATIOS, out.videoDefaults.aspectRatio);
    if (vd.silencePace !== undefined) out.videoDefaults.silencePace = oneOf(vd.silencePace, SILENCE_PACES, out.videoDefaults.silencePace);
    if (vd.aiDisclosureDefault !== undefined) out.videoDefaults.aiDisclosureDefault = vd.aiDisclosureDefault === true || vd.aiDisclosureDefault === 'true';
    if (vd.renderTarget !== undefined) out.videoDefaults.renderTarget = oneOf(vd.renderTarget, RENDER_TARGETS, out.videoDefaults.renderTarget);
    if (vd.captionStyle !== undefined) out.videoDefaults.captionStyle = cleanText(vd.captionStyle, 60) || out.videoDefaults.captionStyle;
  }
  if (src.timezone !== undefined && isValidTimezone(src.timezone)) out.timezone = src.timezone;
  return out;
}

function normalizeStudioSettingsShallow(base) {
  const d = JSON.parse(JSON.stringify(DEFAULT_STUDIO_SETTINGS));
  if (!isObj(base)) return d;
  if (isObj(base.brandContext)) Object.assign(d.brandContext, base.brandContext);
  if (Array.isArray(base.transcriptionDictionary)) d.transcriptionDictionary = normalizeDictionary(base.transcriptionDictionary);
  if (isObj(base.videoDefaults)) Object.assign(d.videoDefaults, base.videoDefaults);
  if (isValidTimezone(base.timezone)) d.timezone = base.timezone;
  return d;
}

// ---------------------------------------------------------------------------
// SSRF-safe public HTTPS URL validation
// ---------------------------------------------------------------------------

function ipv4ToParts(ip) {
  return ip.split('.').map((n) => Number(n));
}

function isPrivateIpv4(ip) {
  const p = ipv4ToParts(ip);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIpv6(ip) {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (v === '::' || v === '::1') return true;
  if (v.startsWith('fc') || v.startsWith('fd')) return true; // ULA
  if (/^fe[89ab]/.test(v)) return true; // link-local
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  const mappedHex = v.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return isPrivateIpv4([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
  }
  return false;
}

function isPrivateAddress(addr) {
  const kind = net.isIP(addr);
  if (kind === 4) return isPrivateIpv4(addr);
  if (kind === 6) return isPrivateIpv6(addr);
  return true;
}

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.corp'];

/**
 * Validate that a URL is public HTTPS. Does not perform DNS resolution.
 * @returns {{ ok: boolean, url?: string, hostname?: string, reason?: string }}
 */
function validatePublicHttpsUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, reason: 'URL is required' };
  if (raw.length > 2048) return { ok: false, reason: 'URL is too long' };
  let u;
  try { u = new URL(raw.trim()); } catch { return { ok: false, reason: 'Invalid URL' }; }
  if (u.protocol !== 'https:') return { ok: false, reason: 'Only https:// URLs are allowed' };
  if (u.username || u.password) return { ok: false, reason: 'URLs with embedded credentials are not allowed' };
  if (u.port && u.port !== '443') return { ok: false, reason: 'Only the default HTTPS port is allowed' };
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return { ok: false, reason: 'Missing host' };
  if (host === 'localhost' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) return { ok: false, reason: 'Local hosts are not allowed' };
  const bare = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) {
    if (isPrivateAddress(bare)) return { ok: false, reason: 'Private or reserved IP addresses are not allowed' };
  } else if (!host.includes('.')) {
    return { ok: false, reason: 'Host must be a public domain' };
  }
  return { ok: true, url: u.toString(), hostname: bare };
}

/** Resolve DNS and reject if any resolved address is private (DNS rebinding guard). */
async function assertPublicHostResolves(hostname, lookup = dns.promises.lookup) {
  const bare = String(hostname || '').replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) return !isPrivateAddress(bare);
  try {
    const addrs = await lookup(bare, { all: true });
    if (!addrs || !addrs.length) return false;
    return addrs.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

module.exports = {
  ASPECT_RATIOS,
  SILENCE_PACES,
  RENDER_TARGETS,
  MAX_DICTIONARY_TERMS,
  DEFAULT_STUDIO_SETTINGS,
  normalizeDictionary,
  normalizeStudioSettings,
  isValidTimezone,
  validatePublicHttpsUrl,
  assertPublicHostResolves,
  isPrivateAddress,
  sanitizeWhiteLabelText: contract.sanitizeWhiteLabelText,
  findBannedVendorTerms: contract.findBannedVendorTerms,
};
